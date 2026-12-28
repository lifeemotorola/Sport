import { randomUUID } from "node:crypto";
import { prisma } from "./prisma";
import {
  createLiveInput,
  deleteLiveInput,
  listLiveInputVideos,
  type LiveInputCredentials,
} from "./cloudflare";
import type { NormalizedCloudflareEvent } from "./webhook";
import type { CreateMatchInput } from "./matches";

// ─────────────────────────────────────────────────────────────────────────────
// Match lifecycle service — the only place that talks to both Prisma and
// Cloudflare, so API routes stay thin and webhook handling is testable.
// ─────────────────────────────────────────────────────────────────────────────

export async function createMatchWithLiveInput(input: CreateMatchInput) {
  // Pre-generate the id so it can be embedded in the live input's `meta`
  // (Cloudflare echoes meta back on some events, giving the webhook a direct
  // path to the match — see resolveMatchForEvent).
  const id = randomUUID();
  const name = `${input.homeTeam} vs ${input.awayTeam} — ${input.competition}`;
  const creds: LiveInputCredentials = await createLiveInput({
    name,
    matchId: id,
    autoRecord: input.autoRecord,
  });
  try {
    return await prisma.match.create({
      data: {
        id,
        homeTeam: input.homeTeam,
        awayTeam: input.awayTeam,
        competition: input.competition,
        venue: input.venue ?? null,
        kickoffTime: input.kickoffTime,
        autoRecord: input.autoRecord,
        showWebScoreboard: input.showWebScoreboard,
        thumbnailUrl: input.thumbnailUrl ?? null,
        liveInputId: creds.liveInputId,
        rtmpsUrl: creds.rtmpsUrl,
        streamKey: creds.streamKey,
        playbackHls: creds.playbackHls,
        playbackDash: creds.playbackDash,
      },
    });
  } catch (err) {
    // Don't orphan a billable Cloudflare live input if the DB write failed.
    if (creds.mode !== "demo") {
      await deleteLiveInput(creds.liveInputId).catch(() => undefined);
    }
    throw err;
  }
}

/**
 * Rotate a match's stream key. Cloudflare has no in-place "new key, same
 * input" operation we can rely on, so rotation = create a fresh live input,
 * repoint the match, then delete the old input (best effort). The playback
 * URL (liveInputId) changes, so update OBS before going live again — and
 * old keys stop working immediately once the old input is deleted.
 */
export async function regenerateMatchStreamKey(matchId: string) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) return null;
  const creds = await createLiveInput({
    name: `${match.homeTeam} vs ${match.awayTeam} — ${match.competition}`,
    matchId: match.id,
    autoRecord: match.autoRecord,
  });
  const updated = await prisma.match.update({
    where: { id: matchId },
    data: {
      liveInputId: creds.liveInputId,
      rtmpsUrl: creds.rtmpsUrl,
      streamKey: creds.streamKey,
      playbackHls: creds.playbackHls,
      playbackDash: creds.playbackDash,
      replayVideoId: null,
    },
  });
  if (match.liveInputId && match.liveInputId !== creds.liveInputId) {
    await deleteLiveInput(match.liveInputId).catch((e) => {
      console.error(`[regenerate] failed to delete old live input ${match.liveInputId}:`, e);
    });
  }
  return updated;
}

export async function deleteMatch(matchId: string) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) return null;
  await prisma.match.delete({ where: { id: matchId } });
  if (match.liveInputId) {
    await deleteLiveInput(match.liveInputId).catch((e) => {
      console.error(`[deleteMatch] failed to delete live input ${match.liveInputId}:`, e);
    });
  }
  return match;
}

// ── Webhook event application ────────────────────────────────────────────────

export interface AppliedEvent {
  matched: boolean;
  action: string;
  matchId: string | null;
  status: string | null;
}

async function resolveMatchForEvent(event: NormalizedCloudflareEvent) {
  if (event.matchId) {
    const byMeta = await prisma.match.findUnique({ where: { id: event.matchId } });
    if (byMeta) return byMeta;
  }
  if (event.liveInputId) {
    const byInput = await prisma.match.findUnique({ where: { liveInputId: event.liveInputId } });
    if (byInput) return byInput;
  }
  if (event.videoUid) {
    const byVideo = await prisma.match.findFirst({ where: { replayVideoId: event.videoUid } });
    if (byVideo) return byVideo;
    // A recording-ready webhook for a Stream *video* carries the video uid,
    // not the live input id. Ask Cloudflare which input recorded it by
    // scanning matches that are awaiting a replay (bounded, best effort).
    const pending = await prisma.match.findMany({
      where: { status: "PROCESSING", liveInputId: { not: null } },
      take: 10,
      orderBy: { updatedAt: "desc" },
    });
    for (const candidate of pending) {
      if (!candidate.liveInputId) continue;
      const videoUids = await listLiveInputVideos(candidate.liveInputId);
      if (videoUids.includes(event.videoUid)) return candidate;
    }
  }
  return null;
}

/**
 * Apply a normalised Cloudflare event to match state. Idempotent by design:
 * Cloudflare may deliver the same event more than once, and out-of-order
 * delivery (e.g. "recorded" before "disconnected") must still converge.
 */
export async function applyCloudflareEvent(event: NormalizedCloudflareEvent): Promise<AppliedEvent> {
  const match = await resolveMatchForEvent(event);
  if (!match) {
    return { matched: false, action: "ignored: no match for event", matchId: null, status: null };
  }

  if (event.type === "live_input.connected") {
    if (match.status === "LIVE") {
      return { matched: true, action: "already-live", matchId: match.id, status: match.status };
    }
    if (match.status === "CANCELLED") {
      return { matched: true, action: "ignored: match cancelled", matchId: match.id, status: match.status };
    }
    const updated = await prisma.match.update({
      where: { id: match.id },
      data: { status: "LIVE" },
    });
    return { matched: true, action: "status→LIVE", matchId: updated.id, status: updated.status };
  }

  if (event.type === "live_input.disconnected") {
    if (match.status !== "LIVE") {
      // Spurious/duplicate disconnect (never went live, already ended, …).
      return { matched: true, action: "ignored: not live", matchId: match.id, status: match.status };
    }
    if (!match.autoRecord) {
      const updated = await prisma.match.update({
        where: { id: match.id },
        data: { status: "FINISHED" },
      });
      return { matched: true, action: "status→FINISHED (no recording)", matchId: updated.id, status: updated.status };
    }
    // Recording enabled: park in PROCESSING until the "recorded/ready"
    // webhook lands. Opportunistically discover the recording uid now.
    let replayVideoId = match.replayVideoId;
    if (match.liveInputId) {
      const vids = await listLiveInputVideos(match.liveInputId);
      replayVideoId = vids[0] ?? replayVideoId;
    }
    const updated = await prisma.match.update({
      where: { id: match.id },
      data: { status: "PROCESSING", ...(replayVideoId ? { replayVideoId } : {}) },
    });
    return { matched: true, action: "status→PROCESSING (awaiting replay)", matchId: updated.id, status: updated.status };
  }

  if (event.type === "video.live_input.recorded") {
    if (event.processingState === "error") {
      const updated = await prisma.match.update({
        where: { id: match.id },
        data: { status: match.status === "PROCESSING" ? "FINISHED" : match.status },
      });
      return { matched: true, action: "recording error → FINISHED", matchId: updated.id, status: updated.status };
    }
    if (event.readyToStream === false) {
      return { matched: true, action: "ignored: recording not ready yet", matchId: match.id, status: match.status };
    }
    let replayVideoId = event.videoUid ?? match.replayVideoId;
    if (!replayVideoId && match.liveInputId) {
      const vids = await listLiveInputVideos(match.liveInputId);
      replayVideoId = vids[0] ?? null;
    }
    const updated = await prisma.match.update({
      where: { id: match.id },
      data: {
        status: match.autoRecord ? "REPLAY" : "FINISHED",
        period: "FULL_TIME",
        ...(replayVideoId ? { replayVideoId } : {}),
      },
    });
    return {
      matched: true,
      action: replayVideoId ? "status→REPLAY (replay attached)" : "status→REPLAY (uid pending)",
      matchId: updated.id,
      status: updated.status,
    };
  }

  return { matched: true, action: "ignored: unknown event type", matchId: match.id, status: match.status };
}
