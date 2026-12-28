import Link from "next/link";
import { CalendarClock, Clapperboard, Radio, Trophy } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { serializeMatch, type MatchView } from "@/lib/matches";
import { MatchCard } from "@/components/MatchCard";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

function Section({
  id,
  title,
  subtitle,
  matches,
  empty,
}: {
  id: string;
  title: string;
  subtitle: string;
  matches: MatchView[];
  empty: string;
}) {
  return (
    <section id={id} className="mt-10">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">{title}</h2>
          <p className="text-sm text-zinc-400">{subtitle}</p>
        </div>
        <span className="shrink-0 rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-bold text-zinc-300">
          {matches.length}
        </span>
      </div>
      {matches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/50 px-6 py-10 text-center text-sm text-zinc-500">
          {empty}{" "}
          <Link href="/dashboard" className="font-bold text-emerald-400 hover:underline">
            Create a fixture in the Broadcaster Dashboard →
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map((m) => (
            <MatchCard key={m.id} match={m} />
          ))}
        </div>
      )}
    </section>
  );
}

export default async function HomePage() {
  const rows = await prisma.match.findMany({
    orderBy: { kickoffTime: "asc" },
    take: 200,
  });
  const all = rows.map((r) => serializeMatch(r));
  const live = all.filter((m) => m.status === "LIVE");
  const processing = all.filter((m) => m.status === "PROCESSING");
  const upcoming = all
    .filter((m) => m.status === "SCHEDULED")
    .sort((a, b) => +new Date(a.kickoffTime) - +new Date(b.kickoffTime));
  const replays = all
    .filter((m) => m.status === "REPLAY" || m.status === "FINISHED")
    .sort((a, b) => +new Date(b.kickoffTime) - +new Date(a.kickoffTime));

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
      {/* Hero */}
      <section className="pitch-lines mt-6 overflow-hidden rounded-3xl border border-zinc-800 bg-gradient-to-br from-emerald-950 via-zinc-900 to-zinc-950 px-6 py-10 sm:px-10">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">
          <Trophy className="h-4 w-4" /> Live football, streamed from OBS
        </p>
        <h1 className="mt-3 max-w-2xl text-3xl font-black leading-tight tracking-tight sm:text-5xl">
          Every match. Live in seconds. <span className="text-emerald-400">Replay forever.</span>
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
          Broadcasters stream from OBS Studio over RTMPS into Cloudflare Stream Live Inputs. Fans watch
          low-latency HLS live — and the same broadcast is automatically recorded as a full-match replay.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a
            href="#live"
            className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-500"
          >
            <span className="h-2 w-2 animate-pulse-dot rounded-full bg-white" /> Watch live now
          </a>
          <a
            href="#replays"
            className="flex items-center gap-2 rounded-xl bg-zinc-800 px-4 py-2.5 text-sm font-bold text-zinc-100 transition hover:bg-zinc-700"
          >
            <Clapperboard className="h-4 w-4" /> Catch up on replays
          </a>
          <span className="flex items-center gap-4 text-xs font-semibold text-zinc-400">
            <span className="flex items-center gap-1.5">
              <Radio className="h-4 w-4 text-red-400" /> {live.length} live now
            </span>
            <span className="flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4 text-amber-400" /> {upcoming.length} upcoming
            </span>
          </span>
        </div>
      </section>

      <Section
        id="live"
        title="Live Matches"
        subtitle="Happening right now — low-latency HLS via Cloudflare Stream."
        matches={live}
        empty="No matches are live right now."
      />

      {processing.length > 0 && (
        <section className="mt-10 rounded-2xl border border-sky-500/30 bg-sky-500/5 p-5">
          <h2 className="text-lg font-extrabold">Replay processing</h2>
          <p className="text-sm text-zinc-400">These streams just ended; Cloudflare is encoding the full-match replay.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {processing.map((m) => (
              <Link
                key={m.id}
                href={`/match/${m.id}`}
                className="flex items-center gap-2 rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold ring-1 ring-zinc-800 transition hover:ring-sky-500/50"
              >
                <StatusBadge status={m.status} /> {m.homeTeam} vs {m.awayTeam}
              </Link>
            ))}
          </div>
        </section>
      )}

      <Section
        id="upcoming"
        title="Upcoming Fixtures"
        subtitle="Kick-off times in your local timezone. Set a reminder by opening the match page."
        matches={upcoming}
        empty="No fixtures scheduled yet."
      />

      <Section
        id="replays"
        title="Full Match Replays (VOD)"
        subtitle="Automatic recordings from Cloudflare Stream — the complete 90 minutes, on demand."
        matches={replays}
        empty="No replays yet — finished broadcasts with Auto-Record enabled will appear here."
      />
    </div>
  );
}
