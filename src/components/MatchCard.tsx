import Link from "next/link";
import { CalendarClock, MapPin, PlayCircle } from "lucide-react";
import { PERIOD_LABELS, type MatchView } from "@/lib/matches";
import { StatusBadge } from "./StatusBadge";

export function teamInitials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return `linear-gradient(135deg, hsl(${h} 65% 22%), hsl(${(h + 60) % 360} 70% 12%))`;
}

export function formatKickoff(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function MatchCard({ match }: { match: MatchView }) {
  const hasScore = match.status === "LIVE" || match.status === "REPLAY" || match.status === "FINISHED" || match.status === "PROCESSING";
  return (
    <Link
      href={`/match/${match.id}`}
      className="group block overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 transition hover:border-emerald-500/50 hover:bg-zinc-900/80"
    >
      {/* Thumbnail */}
      <div className="pitch-lines relative h-36" style={{ background: gradientFor(match.competition + match.homeTeam) }}>
        {match.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={match.thumbnailUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center gap-3">
            <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/25 bg-black/30 text-lg font-extrabold tracking-wide">
              {teamInitials(match.homeTeam)}
            </span>
            <span className="text-sm font-black uppercase tracking-widest text-white/60">vs</span>
            <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/25 bg-black/30 text-lg font-extrabold tracking-wide">
              {teamInitials(match.awayTeam)}
            </span>
          </div>
        )}
        <div className="absolute left-3 top-3 flex items-center gap-2">
          <StatusBadge status={match.status} />
          <span className="rounded bg-black/60 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white/90">
            {match.competition}
          </span>
        </div>
        {match.status === "REPLAY" && (
          <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
            <PlayCircle className="h-3.5 w-3.5" /> Watch replay
          </span>
        )}
        {match.status === "LIVE" && (
          <span className="absolute bottom-3 right-3 rounded bg-black/70 px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide text-red-300">
            {PERIOD_LABELS[match.period]}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-400">{match.competition}</p>
        <div className="mt-2 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-bold">{match.homeTeam}</p>
            <p className="truncate font-bold">{match.awayTeam}</p>
          </div>
          {hasScore ? (
            <div className="shrink-0 rounded-lg bg-zinc-800 px-3 py-1.5 text-center font-mono text-lg font-extrabold tabular-nums">
              {match.homeGoals} – {match.awayGoals}
            </div>
          ) : (
            <span className="shrink-0 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-300">
              vs
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5" /> {formatKickoff(match.kickoffTime)}
          </span>
          {match.venue && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> {match.venue}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
