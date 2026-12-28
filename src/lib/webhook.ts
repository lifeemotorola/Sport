import { createHmac, timingSafeEqual } from "node:crypto";

// ─────────────────────────────────────────────────────────────────────────────
// Cloudflare webhook verification + payload normalisation
//
// Cloudflare Stream speaks TWO webhook dialects and this app accepts both on
// the same endpoint (POST /api/webhooks/cloudflare):
//
// 1) Stream video-processing webhook — registered via
//      PUT /accounts/{id}/stream/webhook { "notificationUrl": "https://…/api/webhooks/cloudflare" }
//    Fires when a recorded video finishes processing. Authenticated with
//      Webhook-Signature: time=<unix>,sig1=<hex HMAC-SHA256(secret, "<time>.<rawBody>")>
//    Payload looks like { uid, readyToStream, state: "ready"|"error", … }.
//
// 2) Cloudflare Notifications ("Stream Live") — Platform Notifications →
//    webhook destination sends live_input.connected / live_input.disconnected
//    with the destination secret in the `cf-webhook-auth` header (no signature).
//    Payload is wrapped as { data: { event_type, input_id, … }, ts }.
//
// The dashboard's "simulate" buttons POST unsigned demo payloads; those are
// accepted ONLY when no secret is configured (demo mode) — see route handler.
//
// Docs: https://developers.cloudflare.com/stream/manage-video-library/using-webhooks/
//       https://developers.cloudflare.com/notifications/notification-available
// ─────────────────────────────────────────────────────────────────────────────

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) {
    // Compare against itself to avoid leaking length via timing.
    timingSafeEqual(bb, bb);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export function parseStreamSignatureHeader(
  header: string | null
): { time: string; sig1: string } | null {
  if (!header) return null;
  const parts: Record<string, string> = {};
  for (const part of header.split(",")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    parts[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  if (!parts.time || !parts.sig1) return null;
  return { time: parts.time, sig1: parts.sig1 };
}

/**
 * Verify a Stream video webhook signature. Rejects timestamps older than
 * `toleranceSeconds` (default 5 min) to bound replay attacks.
 */
export function verifyStreamSignature(opts: {
  secret: string;
  signatureHeader: string | null;
  rawBody: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): boolean {
  const parsed = parseStreamSignatureHeader(opts.signatureHeader);
  if (!parsed) return false;
  const tolerance = opts.toleranceSeconds ?? 300;
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ts = Number(parsed.time);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > tolerance) return false;
  const expected = createHmac("sha256", opts.secret)
    .update(`${parsed.time}.${opts.rawBody}`)
    .digest("hex");
  return timingSafeEqualStr(expected.toLowerCase(), parsed.sig1.toLowerCase());
}

/** Verify a shared-secret header (Notifications `cf-webhook-auth`, admin token). */
export function verifySharedSecret(headerValue: string | null, secret: string): boolean {
  if (!headerValue || !secret) return false;
  return timingSafeEqualStr(headerValue, secret);
}

// ── Payload normalisation ────────────────────────────────────────────────────

export type NormalizedEventType =
  | "live_input.connected"
  | "live_input.disconnected"
  | "video.live_input.recorded"
  | "unknown";

export interface NormalizedCloudflareEvent {
  type: NormalizedEventType;
  /** Cloudflare live input uid, when the payload carries one. */
  liveInputId: string | null;
  /** Our match id, when Cloudflare echoes meta.matchId back. */
  matchId: string | null;
  /** Recorded video uid for recorded/ready events. */
  videoUid: string | null;
  readyToStream: boolean | null;
  processingState: string | null;
}

function firstString(...vals: unknown[]): string | null {
  for (const v of vals) {
    if (typeof v === "string" && v.length > 0) return v;
  }
  return null;
}

export function normalizeCloudflareEvent(payload: unknown): NormalizedCloudflareEvent {
  const root = (payload ?? {}) as Record<string, any>;
  const data: Record<string, any> =
    root.data && typeof root.data === "object" ? root.data : root;

  const liveInputId = firstString(
    data.input_id,
    data.live_input_id,
    data.liveInputId,
    data.liveInput?.uid,
    data.liveInput?.id,
    root.input_id,
    root.liveInputId,
    data.meta?.liveInputId,
    data.meta?.live_input_id
  );
  const matchId = firstString(data.meta?.matchId, data.matchId, root.matchId);
  const videoUid = firstString(
    data.video_uid,
    data.videoUid,
    data.video?.uid,
    // Stream processing webhook: the video's own uid is at the top level.
    root.uid && (root.readyToStream !== undefined || root.state !== undefined) ? root.uid : null,
    data.uid && data !== root ? data.uid : null
  );

  const rawType = firstString(
    data.event_type,
    data.eventType,
    data.type,
    data.event,
    root.event_type,
    root.eventType,
    root.type,
    root.event
  )?.toLowerCase();

  let type: NormalizedEventType = "unknown";
  if (rawType === "live_input.connected" || rawType === "live_input_connected") {
    type = "live_input.connected";
  } else if (rawType === "live_input.disconnected" || rawType === "live_input_disconnected") {
    type = "live_input.disconnected";
  } else if (
    rawType === "video.live_input.recorded" ||
    rawType === "live_input.recorded" ||
    rawType === "video.ready" ||
    rawType === "video.live_input.ready"
  ) {
    type = "video.live_input.recorded";
  } else if (!rawType && (root.readyToStream !== undefined || root.state !== undefined)) {
    // Stream video-processing webhook shape.
    type = "video.live_input.recorded";
  }

  const readyToStream =
    typeof root.readyToStream === "boolean"
      ? root.readyToStream
      : typeof data.readyToStream === "boolean"
        ? data.readyToStream
        : null;
  const processingState = firstString(root.state, data.state) ?? null;

  const resolvedVideoUid =
    videoUid ?? (type === "video.live_input.recorded" ? firstString(root.uid, data.uid) : null);

  return {
    type,
    liveInputId,
    matchId,
    videoUid: resolvedVideoUid,
    readyToStream,
    processingState,
  };
}
