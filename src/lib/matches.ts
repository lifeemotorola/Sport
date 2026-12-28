import { z } from "zod";

// ── Domain constants ─────────────────────────────────────────────────────────
// `status`/`period` are Strings in SQLite (see prisma/schema.prisma) — these
// const arrays are the single source of truth and are enforced with zod.

export const MATCH_STATUSES = [
  "SCHEDULED",
  "LIVE",
  "PROCESSING",
  "REPLAY",
  "FINISHED",
  "CANCELLED",
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const MATCH_PERIODS = [
  "PRE_MATCH",
  "FIRST_HALF",
  "HALF_TIME",
  "SECOND_HALF",
  "FULL_TIME",
] as const;
export type MatchPeriod = (typeof MATCH_PERIODS)[number];

export const PERIOD_LABELS: Record<MatchPeriod, string> = {
  PRE_MATCH: "Pre-Match",
  FIRST_HALF: "1st Half",
  HALF_TIME: "Half Time",
  SECOND_HALF: "2nd Half",
  FULL_TIME: "Full Time",
};

/** Badge text shown to fans. SCHEDULED is marketed as "UPCOMING". */
export const STATUS_LABELS: Record<MatchStatus, string> = {
  SCHEDULED: "UPCOMING",
  LIVE: "LIVE",
  PROCESSING: "REPLAY PROCESSING",
  REPLAY: "REPLAY",
  FINISHED: "FINISHED",
  CANCELLED: "CANCELLED",
};

// ── Validation schemas (shared by API routes) ────────────────────────────────

export const createMatchSchema = z.object({
  homeTeam: z.string().trim().min(1, "Home team is required").max(80),
  awayTeam: z.string().trim().min(1, "Away team is required").max(80),
  competition: z.string().trim().min(1, "Competition is required").max(120),
  venue: z.string().trim().max(160).optional().nullable(),
  kickoffTime: z.coerce.date(),
  autoRecord: z.boolean().default(true),
  showWebScoreboard: z.boolean().default(true),
  thumbnailUrl: z.string().trim().url().max(2048).optional().nullable(),
});
export type CreateMatchInput = z.infer<typeof createMatchSchema>;

export const updateScoreSchema = z
  .object({
    homeGoals: z.number().int().min(0).max(50).optional(),
    awayGoals: z.number().int().min(0).max(50).optional(),
    period: z.enum(MATCH_PERIODS).optional(),
  })
  .refine((v) => v.homeGoals !== undefined || v.awayGoals !== undefined || v.period !== undefined, {
    message: "Provide at least one of homeGoals, awayGoals, period",
  });
export type UpdateScoreInput = z.infer<typeof updateScoreSchema>;

/** Producer overlay toggle — PATCH /api/matches/[id]/overlay */
export const overlayUpdateSchema = z.object({
  showWebScoreboard: z.boolean(),
});
export type OverlayUpdateInput = z.infer<typeof overlayUpdateSchema>;

export const updateMatchSchema = z
  .object({
    homeTeam: z.string().trim().min(1).max(80).optional(),
    awayTeam: z.string().trim().min(1).max(80).optional(),
    competition: z.string().trim().min(1).max(120).optional(),
    venue: z.string().trim().max(160).nullable().optional(),
    kickoffTime: z.coerce.date().optional(),
    status: z.enum(MATCH_STATUSES).optional(),
    period: z.enum(MATCH_PERIODS).optional(),
    homeGoals: z.number().int().min(0).max(50).optional(),
    awayGoals: z.number().int().min(0).max(50).optional(),
    autoRecord: z.boolean().optional(),
    showWebScoreboard: z.boolean().optional(),
    thumbnailUrl: z.string().trim().url().max(2048).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update" });

export const chatMessageSchema = z.object({
  author: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(40, "Name is too long")
    .default("Fan"),
  message: z
    .string()
    .trim()
    .min(1, "Message is required")
    .max(500, "Message is too long"),
});

// ── Serialisation ────────────────────────────────────────────────────────────
// PUBLIC serialisation must NEVER leak `streamKey` (and we also withhold the
// RTMPS ingest URL — fans only need the playback/live-input id, which is not
// secret: it is embedded in every public playback URL).

type MatchRow = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  competition: string;
  venue: string | null;
  kickoffTime: Date;
  status: string;
  period: string;
  homeGoals: number;
  awayGoals: number;
  autoRecord: boolean;
  showWebScoreboard?: boolean;
  liveInputId: string | null;
  rtmpsUrl: string | null;
  streamKey: string | null;
  playbackHls: string | null;
  playbackDash: string | null;
  replayVideoId: string | null;
  thumbnailUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export interface MatchView {
  id: string;
  homeTeam: string;
  awayTeam: string;
  competition: string;
  venue: string | null;
  kickoffTime: string;
  status: MatchStatus;
  period: MatchPeriod;
  homeGoals: number;
  awayGoals: number;
  autoRecord: boolean;
  showWebScoreboard: boolean;
  liveInputId: string | null;
  rtmpsUrl?: string | null;
  streamKey?: string | null;
  playbackHls: string | null;
  playbackDash: string | null;
  replayVideoId: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export function serializeMatch(match: MatchRow, opts?: { includeCredentials?: boolean }): MatchView {
  const base: MatchView = {
    id: match.id,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    competition: match.competition,
    venue: match.venue,
    kickoffTime: match.kickoffTime.toISOString(),
    status: match.status as MatchStatus,
    period: match.period as MatchPeriod,
    homeGoals: match.homeGoals,
    awayGoals: match.awayGoals,
    autoRecord: match.autoRecord,
    // ?? true: rows created before the overlay field existed default to shown.
    showWebScoreboard: match.showWebScoreboard ?? true,
    liveInputId: match.liveInputId,
    playbackHls: match.playbackHls,
    playbackDash: match.playbackDash,
    replayVideoId: match.replayVideoId,
    thumbnailUrl: match.thumbnailUrl,
    createdAt: match.createdAt.toISOString(),
    updatedAt: match.updatedAt.toISOString(),
  };
  if (opts?.includeCredentials) {
    base.rtmpsUrl = match.rtmpsUrl;
    base.streamKey = match.streamKey;
  }
  return base;
}

/** The id Cloudflare expects in the player embed URL for the current state. */
export function playbackIdFor(match: {
  status: string;
  liveInputId: string | null;
  replayVideoId: string | null;
}): string | null {
  if (match.status === "REPLAY" || match.status === "FINISHED") {
    return match.replayVideoId ?? match.liveInputId;
  }
  if (match.status === "LIVE" || match.status === "PROCESSING") {
    return match.liveInputId;
  }
  return null;
}

/** Demo placeholder ids (generated when Cloudflare env vars are absent). */
export function isDemoId(id: string | null | undefined): boolean {
  return !!id && id.startsWith("demo_");
}
