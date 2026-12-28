import { randomUUID } from "node:crypto";

// ─────────────────────────────────────────────────────────────────────────────
// Cloudflare Stream Live Inputs client
// Docs: https://developers.cloudflare.com/stream/stream-live/start-stream-live/
// API:  POST /accounts/{account_id}/stream/live_inputs
//
// DEMO MODE: when CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN are unset this
// module returns clearly-labelled placeholder credentials (ids/keys prefixed
// `demo_`) instead of calling the API. That lets the whole platform — match
// creation, dashboard, webhook simulation, chat — be exercised locally with
// zero Cloudflare setup, while making it impossible to mistake a demo key for
// a real one (the UI renders a DEMO MODE banner and a "waiting for OBS" slate
// instead of a broken iframe).
// ─────────────────────────────────────────────────────────────────────────────

const CF_API_BASE = "https://api.cloudflare.com/client/v4";
/** Real RTMPS ingest endpoint returned by Cloudflare in `rtmps.url`. */
export const DEFAULT_RTMPS_URL = "rtmps://live.cloudflare.com:443/live/";

export interface LiveInputCredentials {
  liveInputId: string;
  rtmpsUrl: string;
  streamKey: string;
  playbackHls: string | null;
  playbackDash: string | null;
  mode: "cloudflare" | "demo";
}

export class CloudflareError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "CloudflareError";
    this.status = status;
  }
}

export interface CloudflareEnv {
  accountId?: string;
  apiToken?: string;
}

export function getCloudflareEnv(env: NodeJS.ProcessEnv = process.env): CloudflareEnv {
  return {
    accountId: env.CLOUDFLARE_ACCOUNT_ID || undefined,
    apiToken: env.CLOUDFLARE_API_TOKEN || undefined,
  };
}

export function isCloudflareConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const { accountId, apiToken } = getCloudflareEnv(env);
  return Boolean(accountId && apiToken);
}

/**
 * Request body for POST /accounts/{id}/stream/live_inputs.
 *
 * Notes from the Cloudflare docs:
 *  - `recording.mode: "automatic"` makes the broadcast viewable over HLS/DASH
 *    *and* records it; when the encoder disconnects the recording transitions
 *    to on-demand (the replay VOD). `"off"` = live-only, nothing recorded.
 *  - `preferLowLatency: true` opts into the LL-HLS pipeline and *requires*
 *    recording.mode to be "automatic" — hence it is tied to autoRecord here.
 */
export function buildCreateLiveInputBody(opts: {
  name: string;
  matchId?: string;
  autoRecord: boolean;
  deleteRecordingAfterDays?: number;
}): Record<string, unknown> {
  return {
    meta: { name: opts.name, ...(opts.matchId ? { matchId: opts.matchId } : {}) },
    enabled: true,
    preferLowLatency: opts.autoRecord,
    recording: {
      mode: opts.autoRecord ? "automatic" : "off",
      timeoutSeconds: 0,
      hideLiveViewerCount: false,
      requireSignedURLs: false,
    },
    ...(opts.deleteRecordingAfterDays
      ? { deleteRecordingAfterDays: opts.deleteRecordingAfterDays }
      : {}),
  };
}

/**
 * Defensively parse a live-input API response. Cloudflare returns e.g.
 * {
 *   result: {
 *     uid: "…", playback: { hls: "…", dash: "…" },
 *     rtmps: { url: "rtmps://live.cloudflare.com:443/live/", streamKey: "…" },
 *     recording: { mode: "automatic", … }, preferLowLatency: true, …
 *   }, success: true
 * }
 * Field names have been stable, but we accept the obvious aliases rather than
 * breaking if Cloudflare normalises casing.
 */
export function parseLiveInputResponse(result: unknown): Omit<LiveInputCredentials, "mode"> {
  const r = (result ?? {}) as Record<string, any>;
  const liveInputId: string | undefined = r.uid ?? r.id ?? r.liveInputId;
  const rtmpsUrl: string = r.rtmps?.url ?? r.rtmpsUrl ?? DEFAULT_RTMPS_URL;
  const streamKey: string | undefined =
    r.rtmps?.streamKey ?? r.streamKey ?? r.rtmp?.streamKey ?? r.rtmp?.stream_key;
  if (!liveInputId) throw new CloudflareError("Cloudflare response missing live input uid", 502);
  if (!streamKey) throw new CloudflareError("Cloudflare response missing rtmps.streamKey", 502);
  return {
    liveInputId,
    rtmpsUrl,
    streamKey,
    playbackHls: r.playback?.hls ?? null,
    playbackDash: r.playback?.dash ?? null,
  };
}

async function cfFetch(
  path: string,
  init: { method: string; body?: unknown },
  env: CloudflareEnv
): Promise<any> {
  const res = await fetch(`${CF_API_BASE}/accounts/${env.accountId}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${env.apiToken}`,
      "Content-Type": "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const msg =
      data.errors?.map((e: any) => e.message).filter(Boolean).join("; ") ||
      `Cloudflare API error (HTTP ${res.status})`;
    throw new CloudflareError(msg, res.status >= 400 && res.status < 600 ? res.status : 502);
  }
  return data.result;
}

function demoCredentials(): LiveInputCredentials {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 24);
  return {
    liveInputId: `demo_${suffix}`,
    rtmpsUrl: DEFAULT_RTMPS_URL,
    streamKey: `demo_${randomUUID().replace(/-/g, "")}`,
    playbackHls: null,
    playbackDash: null,
    mode: "demo",
  };
}

/** Create a Cloudflare live input (or demo placeholder credentials). */
export async function createLiveInput(opts: {
  name: string;
  matchId?: string;
  autoRecord: boolean;
}): Promise<LiveInputCredentials> {
  const env = getCloudflareEnv();
  if (!env.accountId || !env.apiToken) return demoCredentials();
  const result = await cfFetch(
    "/stream/live_inputs",
    { method: "POST", body: buildCreateLiveInputBody(opts) },
    env
  );
  return { ...parseLiveInputResponse(result), mode: "cloudflare" };
}

/** Best-effort delete. Used on match delete and when rotating keys. */
export async function deleteLiveInput(liveInputId: string): Promise<{ mode: string }> {
  const env = getCloudflareEnv();
  if (!env.accountId || !env.apiToken || liveInputId.startsWith("demo_")) {
    return { mode: "demo" };
  }
  await cfFetch(`/stream/live_inputs/${liveInputId}`, { method: "DELETE" }, env);
  return { mode: "cloudflare" };
}

/**
 * Videos recorded by a live input, newest first. Used after a disconnect /
 * "recorded" webhook to discover the replay VOD uid to attach to the match.
 * Returns [] in demo mode (the dashboard simulator supplies a demo uid).
 */
export async function listLiveInputVideos(liveInputId: string): Promise<string[]> {
  const env = getCloudflareEnv();
  if (!env.accountId || !env.apiToken || liveInputId.startsWith("demo_")) return [];
  try {
    const result = await cfFetch(`/stream/live_inputs/${liveInputId}/videos`, { method: "GET" }, env);
    const arr: any[] = Array.isArray(result) ? result : [];
    return arr
      .map((v) => v?.uid ?? v?.id)
      .filter((x): x is string => typeof x === "string" && x.length > 0);
  } catch {
    return [];
  }
}

// ── Live ingest telemetry (GET /stream/live_inputs/{id} + active video) ─────
// Cloudflare's LiveInput object exposes `status` as a connection-state STRING
// ("connected" | "reconnected" | "reconnecting" | "client_disconnect" |
// "ttl_exceeded" | "failed_to_connect" | "failed_to_reconnect" |
// "new_configuration_accepted" | null) — it does not document framerate or
// bitrate fields. Resolution is available on the *active* live video object
// (`input.width/height`, video state "live-inprogress"). This module therefore
// combines both payloads and surfaces framerate/bitrate when Cloudflare
// returns them (defensive alias handling), otherwise honestly reports null —
// OBS's own output stats remain the authoritative encoder-bitrate readout.
// Demo mode synthesises labelled placeholder telemetry from the match status.

export type IngestConnectionState = "CONNECTED" | "RECONNECTING" | "DISCONNECTED" | "UNKNOWN";
export type BitrateHealth = "EXCELLENT" | "GOOD" | "FAIR" | "POOR" | "UNKNOWN";

export interface LiveInputTelemetry {
  liveInputId: string | null;
  connectionState: IngestConnectionState;
  rawStatus: string | null;
  enabled: boolean | null;
  width: number | null;
  height: number | null;
  resolutionLabel: string | null;
  framerate: number | null;
  bitrateKbps: number | null;
  audioBitrateKbps: number | null;
  activeVideoId: string | null;
  activeVideoState: string | null;
  bitrateHealth: BitrateHealth;
  source: "cloudflare" | "demo" | "none" | "error";
  checkedAt: string;
}

function positiveNumber(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

export function resolutionLabelFor(width: number | null, height: number | null): string | null {
  // Cloudflare uses -1 for "unknown" dimensions — treat non-positives as missing.
  if (!width || !height || width <= 0 || height <= 0) return null;
  const tier =
    height >= 2160 ? "2160p · 4K" : height >= 1080 ? "1080p" : height >= 720 ? "720p" : height >= 480 ? "480p" : height >= 360 ? "360p" : `${height}p`;
  return `${width}×${height} · ${tier}`;
}

/** Health graded against a 1080p60 football rig target of 6000–8000 kbps. */
export function assessBitrateHealth(
  bitrateKbps: number | null,
  connectionState: IngestConnectionState
): BitrateHealth {
  if (connectionState === "DISCONNECTED" || bitrateKbps == null) return "UNKNOWN";
  if (bitrateKbps >= 6000) return "EXCELLENT";
  if (bitrateKbps >= 4500) return "GOOD";
  if (bitrateKbps >= 2500) return "FAIR";
  return "POOR";
}

export function normalizeLiveInputTelemetry(
  liveInput: unknown,
  activeVideo: unknown,
  opts?: { source?: LiveInputTelemetry["source"]; checkedAt?: string }
): LiveInputTelemetry {
  const r = (liveInput ?? {}) as Record<string, any>;
  const v = (activeVideo ?? {}) as Record<string, any>;
  const rawStatusRaw =
    (typeof r.status === "string" ? r.status : null) ??
    r.status?.state ??
    r.status?.current?.state ??
    null;
  const rawStatus = typeof rawStatusRaw === "string" ? rawStatusRaw.toLowerCase() : null;
  const activeVideoState =
    (typeof v.status?.state === "string" ? v.status.state : null) ?? null;

  let connectionState: IngestConnectionState;
  if (rawStatus === "connected" || rawStatus === "reconnected") connectionState = "CONNECTED";
  else if (rawStatus === "reconnecting") connectionState = "RECONNECTING";
  else if (
    rawStatus === "client_disconnect" ||
    rawStatus === "ttl_exceeded" ||
    rawStatus === "failed_to_connect" ||
    rawStatus === "failed_to_reconnect"
  )
    connectionState = "DISCONNECTED";
  else if (activeVideoState === "live-inprogress") connectionState = "CONNECTED";
  else connectionState = "UNKNOWN";

  const width = positiveNumber(v.input?.width ?? v.width ?? r.input?.width ?? r.videoWidth ?? r.width);
  const height = positiveNumber(v.input?.height ?? v.height ?? r.input?.height ?? r.videoHeight ?? r.height);
  const framerate = positiveNumber(
    v.input?.framerate ?? v.input?.frameRate ?? v.input?.fps ?? v.framerate ?? v.frameRate ?? v.fps ??
      r.framerate ?? r.frameRate ?? r.fps
  );
  const bitrateBps = positiveNumber(v.input?.bitrateBps ?? v.bitrateBps ?? r.bitrateBps);
  const bitrateKbps =
    positiveNumber(
      v.input?.bitrateKbps ?? v.input?.videoBitrateKbps ?? v.input?.bitRateKbps ?? v.videoBitrateKbps ?? v.bitrateKbps ?? v.bitRateKbps ??
        r.input?.bitrateKbps ?? r.videoBitrateKbps ?? r.bitrateKbps ?? r.bitRateKbps
    ) ?? (bitrateBps ? Math.round(bitrateBps / 1000) : null);
  const audioBitrateKbps = positiveNumber(
    v.input?.audioBitrateKbps ?? v.audioBitrateKbps ?? r.audioBitrateKbps
  );

  return {
    liveInputId: (r.uid ?? r.id ?? null) as string | null,
    connectionState,
    rawStatus,
    enabled: typeof r.enabled === "boolean" ? r.enabled : null,
    width,
    height,
    resolutionLabel: resolutionLabelFor(width, height),
    framerate,
    bitrateKbps,
    audioBitrateKbps,
    activeVideoId: (v.uid ?? v.id ?? null) as string | null,
    activeVideoState,
    bitrateHealth: assessBitrateHealth(bitrateKbps, connectionState),
    source: opts?.source ?? "cloudflare",
    checkedAt: opts?.checkedAt ?? new Date().toISOString(),
  };
}

async function fetchActiveLiveVideo(liveInputId: string): Promise<any | null> {
  const env = getCloudflareEnv();
  const result = await cfFetch(`/stream/live_inputs/${liveInputId}/videos`, { method: "GET" }, env);
  const arr: any[] = Array.isArray(result) ? result : [];
  return arr.find((x) => x?.status?.state === "live-inprogress") ?? null;
}

/** Telemetry for the dashboard's 10s ingest monitor (real API or labelled demo). */
export async function getLiveInputTelemetry(
  liveInputId: string | null,
  matchStatus?: string | null
): Promise<LiveInputTelemetry> {
  const checkedAt = new Date().toISOString();
  if (!liveInputId) {
    return {
      liveInputId: null, connectionState: "UNKNOWN", rawStatus: null, enabled: null,
      width: null, height: null, resolutionLabel: null, framerate: null,
      bitrateKbps: null, audioBitrateKbps: null, activeVideoId: null,
      activeVideoState: null, bitrateHealth: "UNKNOWN", source: "none", checkedAt,
    };
  }
  const env = getCloudflareEnv();
  if (!env.accountId || !env.apiToken || liveInputId.startsWith("demo_")) {
    const live = matchStatus === "LIVE";
    return {
      liveInputId,
      connectionState: live ? "CONNECTED" : "DISCONNECTED",
      rawStatus: live ? "connected" : "client_disconnect",
      enabled: true,
      width: live ? 1920 : null,
      height: live ? 1080 : null,
      resolutionLabel: live ? "1920×1080 · 1080p" : null,
      framerate: live ? 60 : null,
      bitrateKbps: live ? 7400 : null,
      audioBitrateKbps: live ? 160 : null,
      activeVideoId: null,
      activeVideoState: live ? "live-inprogress" : null,
      bitrateHealth: live ? "EXCELLENT" : "UNKNOWN",
      source: "demo",
      checkedAt,
    };
  }
  const liveInput = await cfFetch(`/stream/live_inputs/${liveInputId}`, { method: "GET" }, env);
  const activeVideo = await fetchActiveLiveVideo(liveInputId).catch(() => null);
  return normalizeLiveInputTelemetry(liveInput, activeVideo, { source: "cloudflare", checkedAt });
}
