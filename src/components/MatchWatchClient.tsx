"use client";

import { useEffect, useState } from "react";
import { CalendarClock, MapPin, Video } from "lucide-react";
import { PERIOD_LABELS, type MatchView } from "@/lib/matches";
import { Scoreboard } from "./Scoreboard";
import { StreamPlayer } from "./StreamPlayer";
import { formatKickoff } from "./MatchCard";

/**
 * Client wrapper for the watch page: polls GET /api/matches/[id] every 4s so
 * score, period, status (LIVE→PROCESSING→REPLAY) and the player update
 * without a page reload — e.g. when OBS connects/disconnects or the
 * broadcaster updates the score in the dashboard.
 */
export function MatchWatchClient({
  initialMatch,
  children,
}: {
  initialMatch: MatchView;
  children: React.ReactNode;
}) {
  const [match, setMatch] = useState<MatchView>(initialMatch);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch(`/api/matches/${initialMatch.id}`, { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && data.match) setMatch(data.match);
      } catch {
        /* transient */
      }
    }
    const t = setInterval(poll, 4000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [initialMatch.id]);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-2xl">
            <StreamPlayer match={match} />
            {/* Producer overlay control: hide the web banner when the rig/OBS
                already burns its own scoreboard graphic into the feed. */}
            {match.showWebScoreboard && <Scoreboard match={match} />}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <CalendarClock className="h-3.5 w-3.5" /> Kick-off
              </p>
              <p className="mt-1.5 text-sm font-bold">{formatKickoff(match.kickoffTime)}</p>
              {match.venue && (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
                  <MapPin className="h-3 w-3" /> {match.venue}
                </p>
              )}
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Match period</p>
              <p className="mt-1.5 text-sm font-bold">{PERIOD_LABELS[match.period]}</p>
              <p className="mt-0.5 text-xs text-zinc-400">Updated live by the broadcaster</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <Video className="h-3.5 w-3.5" /> Replay recording
              </p>
              <p className="mt-1.5 text-sm font-bold">{match.autoRecord ? "Auto-record on" : "Auto-record off"}</p>
              <p className="mt-0.5 text-xs text-zinc-400">
                {match.status === "REPLAY"
                  ? "Full-match replay is ready."
                  : match.status === "PROCESSING"
                    ? "Encoding the replay VOD now…"
                    : "Replay appears here after the final whistle."}
              </p>
            </div>
          </div>
        </div>

        {children}
      </div>
    </div>
  );
}
