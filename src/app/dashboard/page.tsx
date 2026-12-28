"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  Eye,
  FlaskConical,
  Gauge,
  KeyRound,
  Minus,
  Play,
  Plus,
  Radio,
  Square,
  Trash2,
  Trophy,
} from "lucide-react";
import {
  MATCH_PERIODS,
  PERIOD_LABELS,
  type MatchPeriod,
  type MatchView,
} from "@/lib/matches";
import { ObsConnectionPanel } from "@/components/ObsConnectionPanel";
import { IngestTelemetry } from "@/components/IngestTelemetry";
import { AlertModal } from "@/components/AlertModal";
import { StatusBadge } from "@/components/StatusBadge";
import { formatKickoff } from "@/components/MatchCard";

const TOKEN_KEY = "sportstream_admin_token";

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function DashboardPage() {
  const [matches, setMatches] = useState<MatchView[]>([]);
  const [demoMode, setDemoMode] = useState(true);
  const [adminRequired, setAdminRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MatchView | null>(null);
  const [token, setToken] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Create form
  const [form, setForm] = useState({
    homeTeam: "",
    awayTeam: "",
    competition: "Premier League",
    venue: "",
    kickoffTime: toLocalInputValue(new Date(Date.now() + 60 * 60 * 1000)),
    autoRecord: true,
  });
  const [creating, setCreating] = useState(false);

  // Score controller (per selected match)
  const [scoreBusy, setScoreBusy] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const t = (localStorage.getItem(TOKEN_KEY) ?? "").trim();
    return t ? { "x-admin-token": t } : {};
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/matches", {
        cache: "no-store",
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Failed to load matches (${res.status})`);
      setMatches(data.matches ?? []);
      setDemoMode(Boolean(data.cloudflare?.demoMode ?? true));
      setAdminRequired(Boolean(data.adminRequired));
      setSelectedId((prev) => prev ?? data.matches?.[0]?.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load matches");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    try {
      setToken(localStorage.getItem(TOKEN_KEY) ?? "");
    } catch {
      /* ignore */
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = useMemo(
    () => matches.find((m) => m.id === selectedId) ?? matches[0] ?? null,
    [matches, selectedId]
  );

  function upsert(match: MatchView) {
    setMatches((prev) => {
      const idx = prev.findIndex((m) => m.id === match.id);
      if (idx === -1) return [match, ...prev];
      const next = [...prev];
      next[idx] = { ...prev[idx], ...match };
      return next;
    });
  }

  async function createMatch(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/matches/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          homeTeam: form.homeTeam,
          awayTeam: form.awayTeam,
          competition: form.competition,
          venue: form.venue || null,
          kickoffTime: new Date(form.kickoffTime).toISOString(),
          autoRecord: form.autoRecord,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string" ? data.error : "Failed to create match — check the fields."
        );
      }
      upsert(data.match);
      setSelectedId(data.match.id);
      setNotice(
        data.cloudflareMode === "demo"
          ? "Fixture created in DEMO MODE — placeholder OBS credentials generated. Add Cloudflare env vars for real streaming."
          : "Fixture created and Cloudflare live input provisioned. Paste the OBS credentials below into OBS."
      );
      setForm((f) => ({ ...f, homeTeam: "", awayTeam: "", venue: "" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create match");
    } finally {
      setCreating(false);
    }
  }

  async function sendScore(patch: { homeGoals?: number; awayGoals?: number; period?: MatchPeriod }) {
    if (!selected || scoreBusy) return;
    const prev = selected;
    upsert({ ...selected, ...patch });
    setScoreBusy(true);
    try {
      const res = await fetch(`/api/matches/${selected.id}/score`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Score update failed");
      upsert(data.match);
    } catch (err) {
      upsert(prev);
      setError(err instanceof Error ? err.message : "Score update failed");
    } finally {
      setScoreBusy(false);
    }
  }

  async function toggleWebScoreboard() {
    if (!selected || scoreBusy) return;
    const prev = selected;
    const next = !selected.showWebScoreboard;
    upsert({ ...selected, showWebScoreboard: next });
    setScoreBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/matches/${selected.id}/overlay`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ showWebScoreboard: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Overlay update failed");
      upsert(data.match);
      setNotice(
        next
          ? "Web scoreboard shown on the watch page."
          : "Web scoreboard hidden — fans see only the OBS feed (burned-in rig graphic)."
      );
    } catch (err) {
      upsert(prev);
      setError(err instanceof Error ? err.message : "Overlay update failed");
    } finally {
      setScoreBusy(false);
    }
  }

  const regenerate = useCallback(
    async (matchId: string): Promise<MatchView> => {
      const res = await fetch(`/api/matches/${matchId}/regenerate-key`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Failed to regenerate key");
      upsert(data.match);
      return data.match;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  async function simulate(kind: "connected" | "disconnected" | "recorded") {
    if (!selected) return;
    setError(null);
    setNotice(null);
    const payload =
      kind === "recorded"
        ? {
            event_type: "video.live_input.recorded",
            input_id: selected.liveInputId,
            video_uid: `demo_replay_${Date.now().toString(36)}`,
          }
        : {
            event_type: kind === "connected" ? "live_input.connected" : "live_input.disconnected",
            input_id: selected.liveInputId,
          };
    try {
      const res = await fetch("/api/webhooks/cloudflare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Webhook simulation failed (${res.status})`);
      setNotice(`Simulated ${payload.event_type} → ${data.action ?? "ok"} (status: ${data.status ?? "—"}).`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} — in real mode this unsigned simulation is rejected; send events from Cloudflare/OBS instead.`
          : "Simulation failed"
      );
    }
  }

  function removeMatch(match: MatchView) {
    // Confirmation now shows as a modal dialog (see AlertModal below).
    setPendingDelete(match);
  }

  async function confirmRemoveMatch() {
    const match = pendingDelete;
    if (!match) return;
    setPendingDelete(null);
    try {
      const res = await fetch(`/api/matches/${match.id}`, { method: "DELETE", headers: authHeaders() });
      if (!res.ok) throw new Error("Failed to delete match");
      setMatches((prev) => prev.filter((m) => m.id !== match.id));
      if (selectedId === match.id) setSelectedId(null);
      setNotice("Match deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete match");
    }
  }

  const inputCls =
    "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-emerald-500";
  const labelCls = "mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400";

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight sm:text-3xl">
            <Gauge className="h-7 w-7 text-emerald-400" /> Pro Broadcast Control Room
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Drive the multi-camera rig: provision the OBS ingest, watch live telemetry, control score/overlay — webhooks flip matches to LIVE and REPLAY automatically.
          </p>
        </div>
        {demoMode ? (
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-300">
            DEMO MODE — placeholder stream keys. Set CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN for real ingest.
          </span>
        ) : (
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300">
            Cloudflare connected
          </span>
        )}
      </div>

      {/* Action alerts render as modal dialogs (error / success / delete-confirm). */}
      <AlertModal
        open={!!error}
        tone="error"
        title="Something went wrong"
        message={error}
        onClose={() => setError(null)}
      />
      <AlertModal
        open={!error && !!notice}
        tone="success"
        title="Done"
        message={notice}
        onClose={() => setNotice(null)}
      />
      <AlertModal
        open={!!pendingDelete}
        tone="confirm"
        title="Delete match?"
        message={
          pendingDelete
            ? `Delete ${pendingDelete.homeTeam} vs ${pendingDelete.awayTeam}?\n\nIts Cloudflare live input will also be deleted. This cannot be undone.`
            : null
        }
        confirmLabel="Delete match"
        cancelLabel="Keep match"
        onConfirm={confirmRemoveMatch}
        onClose={() => setPendingDelete(null)}
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Left column: create form + admin token */}
        <div className="space-y-6">
          <form onSubmit={createMatch} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
            <h2 className="flex items-center gap-2 text-base font-extrabold">
              <Trophy className="h-4 w-4 text-emerald-400" /> Create Match Fixture
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Provisions a Cloudflare live input (RTMPS ingest + low-latency HLS) via{" "}
              <code className="font-mono text-zinc-300">POST /stream/live_inputs</code>.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className={labelCls} htmlFor="homeTeam">Home Team</label>
                <input id="homeTeam" required value={form.homeTeam} onChange={(e) => setForm({ ...form, homeTeam: e.target.value })} placeholder="Arsenal" className={inputCls} />
              </div>
              <div>
                <label className={labelCls} htmlFor="awayTeam">Away Team</label>
                <input id="awayTeam" required value={form.awayTeam} onChange={(e) => setForm({ ...form, awayTeam: e.target.value })} placeholder="Chelsea" className={inputCls} />
              </div>
              <div>
                <label className={labelCls} htmlFor="competition">League / Competition</label>
                <input id="competition" required value={form.competition} onChange={(e) => setForm({ ...form, competition: e.target.value })} placeholder="Premier League" className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} htmlFor="kickoff">Kick-off</label>
                  <input id="kickoff" type="datetime-local" required value={form.kickoffTime} onChange={(e) => setForm({ ...form, kickoffTime: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="venue">Venue (optional)</label>
                  <input id="venue" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="Emirates Stadium" className={inputCls} />
                </div>
              </div>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5">
                <span className="text-sm">
                  <span className="font-bold">Auto-Record Full-Match Replay</span>
                  <span className="block text-xs text-zinc-500">
                    recording.mode = “automatic” + preferLowLatency (LL-HLS). The finished recording becomes the VOD replay.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={form.autoRecord}
                  onChange={(e) => setForm({ ...form, autoRecord: e.target.checked })}
                  className="h-5 w-5 shrink-0 accent-emerald-500"
                />
              </label>
              <button
                type="submit"
                disabled={creating}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Radio className="h-4 w-4" /> {creating ? "Provisioning live input…" : "Create Fixture + Generate Stream Key"}
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide">
              <KeyRound className="h-4 w-4 text-emerald-400" /> Admin Token (optional)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              {adminRequired
                ? "ADMIN_API_TOKEN is set on the server — paste it here; it is sent as x-admin-token and stored only in this browser."
                : "No ADMIN_API_TOKEN set on the server (open demo mode). Set one in .env before exposing this dashboard publicly."}
            </p>
            <div className="mt-3 flex gap-2">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Admin token"
                className={inputCls}
              />
              <button
                type="button"
                onClick={async () => {
                  try { localStorage.setItem(TOKEN_KEY, token.trim()); } catch { /* ignore */ }
                  await load();
                  setNotice("Admin token saved in this browser — reloading matches.");
                }}
                className="shrink-0 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-bold hover:bg-zinc-700"
              >
                Save
              </button>
            </div>
            <div className="mt-4 rounded-xl bg-zinc-950 p-3 text-xs text-zinc-400">
              <p className="font-bold uppercase tracking-wider text-zinc-500">Cloudflare webhook URL</p>
              <code className="mt-1 block break-all font-mono text-emerald-200">
                {(typeof window !== "undefined" ? window.location.origin : "")}/api/webhooks/cloudflare
              </code>
              <p className="mt-1">Register this in Cloudflare (see README) so connected/disconnected/recorded events reach this app.</p>
            </div>
          </div>
        </div>

        {/* Right column: fixture list + selected match controls */}
        <div className="min-w-0 space-y-6">
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold">Fixtures</h2>
              <button onClick={load} className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-bold hover:bg-zinc-700">
                Refresh
              </button>
            </div>
            {loading ? (
              <p className="py-8 text-center text-sm text-zinc-500">Loading matches…</p>
            ) : matches.length === 0 ? (
              <p className="py-8 text-center text-sm text-zinc-500">No matches yet — create your first fixture on the left.</p>
            ) : (
              <ul className="space-y-2">
                {matches.map((m) => (
                  <li
                    key={m.id}
                    className={`flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5 ${
                      selected?.id === m.id ? "border-emerald-500/60 bg-emerald-500/5" : "border-zinc-800 bg-zinc-950/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(m.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <StatusBadge status={m.status} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">
                          {m.homeTeam} vs {m.awayTeam}
                        </span>
                        <span className="block text-xs text-zinc-500">
                          {m.competition} · {formatKickoff(m.kickoffTime)} · {m.homeGoals}–{m.awayGoals} · {PERIOD_LABELS[m.period]} · scoreboard {m.showWebScoreboard ? "on" : "off"}
                        </span>
                      </span>
                    </button>
                    <Link
                      href={`/match/${m.id}`}
                      className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-bold hover:bg-zinc-700"
                      title="Open watch page"
                    >
                      <Eye className="h-3.5 w-3.5" /> Watch
                    </Link>
                    <button
                      type="button"
                      onClick={() => removeMatch(m)}
                      className="rounded-lg bg-zinc-800 p-1.5 text-zinc-400 transition hover:bg-red-500/20 hover:text-red-300"
                      title="Delete match"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selected && (
            <>
              <ObsConnectionPanel match={selected} regenerate={regenerate} onRegenerated={upsert} />
              <IngestTelemetry matchId={selected.id} />

              {/* Live score & match controller */}
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
                <h2 className="flex items-center gap-2 text-base font-extrabold">
                  <Gauge className="h-4 w-4 text-emerald-400" /> Scoreboard &amp; Overlay Controls
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  {selected.homeTeam} vs {selected.awayTeam} — updates appear on the watch page within a few seconds.
                </p>
                <div className="mt-4 grid items-center gap-4 sm:grid-cols-[1fr_auto_1fr]">
                  <ScoreStepper label={selected.homeTeam} value={selected.homeGoals} disabled={scoreBusy} onChange={(v) => sendScore({ homeGoals: v })} />
                  <span className="text-center font-mono text-3xl font-black text-zinc-600">–</span>
                  <ScoreStepper label={selected.awayTeam} value={selected.awayGoals} disabled={scoreBusy} onChange={(v) => sendScore({ awayGoals: v })} />
                </div>
                <div className="mt-4">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Match Period</p>
                  <div className="flex flex-wrap gap-2">
                    {MATCH_PERIODS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        disabled={scoreBusy}
                        onClick={() => sendScore({ period: p })}
                        className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                          selected.period === p
                            ? "bg-emerald-500 text-zinc-950"
                            : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                        }`}
                      >
                        {PERIOD_LABELS[p]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold">Show Web Scoreboard</p>
                    <p className="mt-0.5 max-w-md text-xs text-zinc-500">
                      {selected.showWebScoreboard
                        ? "Fans see the webpage HTML scoreboard banner under the player."
                        : "Banner hidden — the rig/OBS is burning its own TV-style scoreboard into the feed."}{" "}
                      Turn off when your OBS scene already carries the graphic.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-bold text-zinc-300">{selected.showWebScoreboard ? "Shown" : "Hidden"}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={selected.showWebScoreboard}
                      aria-label="Show web scoreboard"
                      disabled={scoreBusy}
                      onClick={toggleWebScoreboard}
                      className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${selected.showWebScoreboard ? "bg-emerald-500" : "bg-zinc-700"}`}
                    >
                      <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${selected.showWebScoreboard ? "translate-x-5" : "translate-x-0"}`} />
                    </button>
                  </div>
                </div>
              </section>

              {/* Webhook simulator (demo/dev aid) */}
              <section className="rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/60 p-5">
                <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-zinc-300">
                  <FlaskConical className="h-4 w-4 text-amber-400" /> Simulate Cloudflare Webhook
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  Posts the same events Cloudflare sends to <code className="font-mono text-zinc-300">/api/webhooks/cloudflare</code>.
                  Works in demo mode (unsigned accepted); with real secrets configured these are rejected — as they should be.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => simulate("connected")} className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-500">
                    <Play className="h-3.5 w-3.5" /> Simulate OBS connected → LIVE
                  </button>
                  <button type="button" onClick={() => simulate("disconnected")} className="flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-bold hover:bg-zinc-700">
                    <Square className="h-3.5 w-3.5" /> Simulate OBS disconnected → PROCESSING
                  </button>
                  <button type="button" onClick={() => simulate("recorded")} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-500">
                    <CalendarClock className="h-3.5 w-3.5" /> Simulate recording ready → REPLAY
                  </button>
                </div>
              </section>

              {/* OBS settings reference */}
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-sm text-zinc-400">
                <h2 className="text-base font-extrabold text-zinc-100">Recommended OBS Settings — 1080p60 Multi-Camera Football Rig</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  <li><b className="text-zinc-200">Video:</b> 1920×1080 @ 60 fps (Output &amp; Canvas).</li>
                  <li><b className="text-zinc-200">Bitrate:</b> 6000–8000 kbps, CBR rate control.</li>
                  <li><b className="text-zinc-200">Keyframe interval:</b> 2 seconds.</li>
                  <li><b className="text-zinc-200">B-frames:</b> 0 / off — required for low-latency HLS.</li>
                  <li><b className="text-zinc-200">Encoder:</b> NVENC/AMF/x264, preset “Fast” (not slower than the match).</li>
                  <li><b className="text-zinc-200">Latency profile:</b> “Ultra low” in OBS stream settings.</li>
                  <li><b className="text-zinc-200">Audio:</b> AAC 160 kbps, 44.1/48 kHz.</li>
                  <li><b className="text-zinc-200">Cameras:</b> SDI/HDMI capture cards or NDI sources → one OBS scene per angle; switch with Studio Mode (Program/Preview).</li>
                  <li><b className="text-zinc-200">Encode once:</b> only the Program feed is encoded/streamed — never one encoder per camera.</li>
                  <li><b className="text-zinc-200">ISO safety:</b> record each camera locally (capture/OBS ISO) so a missed cut can be re-edited later.</li>
                  <li><b className="text-zinc-200">Network:</b> wired Ethernet preferred; uplink headroom ≥ 2× encoder bitrate, bonded/second link as failover.</li>
                  <li><b className="text-zinc-200">Pipeline:</b> OBS → RTMPS → Cloudflare Live Input → LL-HLS + automatic recording → this app.</li>
                </ul>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ScoreStepper({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-center">
      <p className="truncate text-xs font-bold uppercase tracking-wide text-zinc-400">{label}</p>
      <div className="mt-2 flex items-center justify-center gap-3">
        <button
          type="button"
          disabled={disabled || value <= 0}
          onClick={() => onChange(Math.max(0, value - 1))}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 font-bold transition hover:bg-zinc-700 disabled:opacity-40"
          aria-label={`Decrease ${label} goals`}
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-10 font-mono text-3xl font-black tabular-nums">{value}</span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(value + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-40"
          aria-label={`Increase ${label} goals`}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
