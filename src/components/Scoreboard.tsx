import { PERIOD_LABELS, type MatchView } from "@/lib/matches";
import { StatusBadge } from "./StatusBadge";
import { teamInitials } from "./MatchCard";

export function Scoreboard({ match }: { match: MatchView }) {
  return (
    <div className="border-b border-zinc-800 bg-zinc-900/70 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-400">
          {match.competition}
          {match.venue ? <span className="text-zinc-500"> · {match.venue}</span> : null}
        </p>
        <div className="flex items-center gap-2">
          {match.status === "LIVE" && (
            <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-zinc-200">
              {PERIOD_LABELS[match.period]}
            </span>
          )}
          <StatusBadge status={match.status} />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-sm font-extrabold text-emerald-300 ring-1 ring-emerald-500/40 sm:flex">
            {teamInitials(match.homeTeam)}
          </span>
          <span className="truncate text-base font-extrabold sm:text-xl">{match.homeTeam}</span>
        </div>
        <div className="rounded-xl bg-zinc-950 px-4 py-1.5 text-center font-mono text-2xl font-black tabular-nums tracking-widest ring-1 ring-zinc-800 sm:px-6 sm:text-3xl">
          {match.homeGoals}
          <span className="mx-1 text-zinc-600">–</span>
          {match.awayGoals}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-3">
          <span className="truncate text-right text-base font-extrabold sm:text-xl">{match.awayTeam}</span>
          <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sm font-extrabold text-sky-300 ring-1 ring-sky-500/40 sm:flex">
            {teamInitials(match.awayTeam)}
          </span>
        </div>
      </div>
    </div>
  );
}
