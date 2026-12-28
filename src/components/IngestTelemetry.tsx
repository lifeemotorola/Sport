"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Gauge, Monitor, RefreshCw, Signal, Timer } from "lucide-react";

export interface IngestTelemetryView {
  liveInputId: string | null;
  connectionState: "CONNECTED" | "RECONNECTING" | "DISCONNECTED" | "UNKNOWN";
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
  bitrateHealth: "EXCELLENT" | "GOOD" | "FAIR" | "POOR" | "UNKNOWN";
  source: "cloudflare" | "demo" | "none" | "error";
  checkedAt: string;
}

const STATE_STYLES: Record<IngestTelemetryView["connectionState"], string> = {
  CONNECTED: "bg-emerald-500 text-zinc-950",
  RECONNECTING: "bg-amber-400 text-zinc-950",
  DISCONNECTED: "bg-zinc-700 text-zinc-300",
  UNKNOWN: "bg-zinc-800 text-zinc-400",
};

const HEALTH_STYLES: Record<IngestTelemetryView["bitrateHealth"], string> = {
  EXCELLENT: "text-emerald-300 ring-emerald-500/50 bg-emerald-500/10",
  GOOD: "text-lime-300 ring-lime-500/50 bg-lime-500/10",
  FAIR: "text-amber-300 ring-amber-500/50 bg-amber-500/10",
  POOR: "text-red-300 ring-red-500/50 bg-red-500/10",
  UNKNOWN: "text-zinc-400 ring-zinc-700 bg-zinc-800/60",
};

function formatBitrate(kbps: number | null): string {
  if (kbps == null) return "—";
  if (kbps >= 1000) return `${(kbps / 1000).toFixed(2)} Mbps`;
  return `${Math.round(kbps)} kbps`;
}

/**
 * Live Ingest Telemetry Monitor — polls GET /api/matches/[id]/status every
 * 10 seconds (which proxies Cloudflare's live-input + active-video endpoints)
 * and shows camera-rig signal health: connection state, incoming resolution,
 * framerate and bitrate health vs the 6–8 Mbps 1080p60 rig target.
 */
export function IngestTelemetry({ matchId }: { matchId: string }) {
  const [telemetry, setTelemetry] = useState<IngestTelemetryView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      try {
        const tok = (localStorage.getItem("sportstream_admin_token") ?? "").trim();
        if (tok) headers["x-admin-token"] = tok;
      } catch {
        /* ignore */
      }
      const res = await fetch(`/api/matches/${matchId}/status`, { cache: "no-store", headers });
      const data = await res.json().catch(() => ({}));
      if (data.telemetry) setTelemetry(data.telemetry);
      if (!res.ok) setError(data.error ?? `Telemetry poll failed (${res.status})`);
      else setError(null);
    } catch {
      setError("Telemetry poll failed — will retry in 10s.");
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    setTelemetry(null);
    setLoading(true);
    setError(null);
    refresh();
    const t = setInterval(refresh, 10_000);
    return () => clearInterval(t);
  }, [refresh]);

  const t = telemetry;
  const metric = (
    icon: React.ReactNode,
    label: string,
    value: React.ReactNode,
    sub?: string
  ) => (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
        {icon} {label}
      </p>
      <div className="mt-1 text-sm font-extrabold tabular-nums">{value}</div>
      {sub && <p className="mt-0.5 truncate text-[11px] text-zinc-500">{sub}</p>}
    </div>
  );

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4" aria-label="Live ingest telemetry">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide">
          <Activity className="h-4 w-4 text-emerald-400" /> Live Ingest Telemetry Monitor
        </h3>
        <div className="flex items-center gap-2">
          {t?.source === "demo" && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
              Demo telemetry
            </span>
          )}
          {t && (
            <span className="flex items-center gap-1 text-[11px] text-zinc-500">
              <Timer className="h-3.5 w-3.5" />
              {new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(
                new Date(t.checkedAt)
              )}
            </span>
          )}
          <button
            type="button"
            onClick={refresh}
            className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-bold text-zinc-200 transition hover:bg-zinc-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading && !t ? "animate-spin" : ""}`} /> Poll now
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">
          {error}
        </p>
      )}

      {loading && !t ? (
        <p className="py-6 text-center text-sm text-zinc-500">Contacting Cloudflare ingest…</p>
      ) : t ? (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-extrabold tracking-wider ${STATE_STYLES[t.connectionState]}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full bg-current ${t.connectionState === "CONNECTED" ? "animate-pulse-dot" : ""}`} />
              {t.connectionState}
            </span>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${HEALTH_STYLES[t.bitrateHealth]}`}>
              Bitrate health: {t.bitrateHealth}
            </span>
            {t.rawStatus && <span className="font-mono text-[11px] text-zinc-500">cloudflare: {t.rawStatus}</span>}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {metric(
              <Monitor className="h-3.5 w-3.5" />,
              "Incoming resolution",
              t.resolutionLabel ?? "—",
              t.activeVideoId ? `active video ${t.activeVideoId.slice(0, 8)}…` : "no active broadcast"
            )}
            {metric(
              <Signal className="h-3.5 w-3.5" />,
              "Framerate",
              t.framerate != null ? `${t.framerate} fps` : "—",
              "rig output fps"
            )}
            {metric(
              <Gauge className="h-3.5 w-3.5" />,
              "Video bitrate",
              formatBitrate(t.bitrateKbps),
              t.audioBitrateKbps != null ? `audio ${formatBitrate(t.audioBitrateKbps)}` : "target 6–8 Mbps"
            )}
            {metric(
              <Activity className="h-3.5 w-3.5" />,
              "Input enabled",
              t.enabled == null ? "—" : t.enabled ? "yes" : "disabled",
              t.source === "cloudflare" ? "via Cloudflare API" : t.source
            )}
          </div>
        </>
      ) : null}

      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
        Polled every 10s from <code className="font-mono text-zinc-300">GET /api/matches/{matchId}/status</code>{" "}
        (Cloudflare live-input status + active video). If Cloudflare doesn't expose framerate/bitrate for an input
        they show as “—”: treat OBS's output bitrate/FPS stats as the encoder source of truth, and this monitor as
        the ingest/signal lock check.
      </p>
    </section>
  );
}
