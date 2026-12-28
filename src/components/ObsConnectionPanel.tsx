"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, Server } from "lucide-react";
import type { MatchView } from "@/lib/matches";
import { AlertModal } from "@/components/AlertModal";

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable (e.g. insecure origin) — value is selectable manually */
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="flex shrink-0 items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-bold text-zinc-200 transition hover:bg-zinc-700"
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/**
 * OBS connection panel: Server URL + Stream Key with show/hide + copy, plus
 * key regeneration. Paste into OBS → Settings → Stream → Service: "Custom…".
 *
 * Note the server value comes from the Cloudflare API (`rtmps.url`); for real
 * inputs it is `rtmps://live.cloudflare.com:443/live/`.
 */
export function ObsConnectionPanel({
  match,
  onRegenerated,
  regenerate,
}: {
  match: MatchView;
  onRegenerated?: (match: MatchView) => void;
  regenerate: (matchId: string) => Promise<MatchView>;
}) {
  const [showKey, setShowKey] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const server = match.rtmpsUrl ?? "rtmps://live.cloudflare.com:443/live/";
  const key = match.streamKey ?? "";

  async function rotate() {
    setRotating(true);
    setError(null);
    try {
      const updated = await regenerate(match.id);
      onRegenerated?.(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to regenerate key");
    } finally {
      setRotating(false);
    }
  }

  const row = (
    label: string,
    icon: React.ReactNode,
    value: string,
    displayValue: string,
    extra?: React.ReactNode
  ) => (
    <div>
      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
        {icon} {label}
      </div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-[13px] text-emerald-200" title={value}>
          {displayValue || "—"}
        </code>
        {extra}
        <CopyButton value={value} label={label} />
      </div>
    </div>
  );

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold uppercase tracking-wide">Camera Rig &amp; OBS Connection</h3>
        <span className="text-[11px] font-semibold text-zinc-500">Settings → Stream → Service: Custom…</span>
      </div>
      <AlertModal
        open={!!error}
        tone="error"
        title="Stream key error"
        message={error}
        onClose={() => setError(null)}
      />
      {row("RTMPS Server URL", <Server className="h-3.5 w-3.5" />, server, server)}
      {row(
        "Stream Key",
        <KeyRound className="h-3.5 w-3.5" />,
        key,
        showKey ? key : key ? "•".repeat(Math.min(key.length, 42)) : "—",
        <button
          type="button"
          onClick={() => setShowKey((s) => !s)}
          className="flex shrink-0 items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-bold text-zinc-200 transition hover:bg-zinc-700"
        >
          {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {showKey ? "Hide" : "Show"}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={rotate}
          disabled={rotating}
          className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${rotating ? "animate-spin" : ""}`} />
          {rotating ? "Regenerating…" : "Regenerate Key"}
        </button>
        <span className="text-[11px] text-zinc-500">
          Rotation provisions a new live input and deletes the old one — the previous key stops working and OBS must be updated.
        </span>
      </div>
      <ul className="list-inside list-disc space-y-1 text-xs text-zinc-400">
        <li><b className="text-zinc-200">1080p60 football:</b> 6000–8000 kbps CBR, 60 fps, keyframe interval 2s.</li>
        <li>Turn <b className="text-zinc-200">B-frames off (0)</b> — required for Cloudflare low-latency HLS (jitter otherwise).</li>
        <li><b className="text-zinc-200">Multi-camera rig:</b> feed every SDI/HDMI/NDI camera into OBS scenes and switch angles in Studio Mode — one Program output streams to Cloudflare.</li>
        <li>OBS → Settings → Stream: pick Service <b className="text-zinc-200">Custom…</b>, paste Server + Key above, then “Start Streaming”.</li>
      </ul>
    </div>
  );
}
