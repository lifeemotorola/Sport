import { CalendarClock, Loader2, Radio } from "lucide-react";
import { isDemoId, playbackIdFor, type MatchView } from "@/lib/matches";
import { formatKickoff } from "./MatchCard";

/**
 * Cloudflare Stream player embed.
 *  - Real playback id → responsive iframe to iframe.videodelivery.net/<id>
 *    (the same embed domain used by @cloudflare/stream-react; a plain iframe
 *    keeps this MVP dependency-free and works for both live inputs and VOD).
 *  - Demo placeholder id / scheduled match → honest "waiting for OBS" slate
 *    instead of a broken iframe.
 */
export function StreamPlayer({ match }: { match: MatchView }) {
  const playbackId = playbackIdFor(match);
  const showIframe = Boolean(playbackId && !isDemoId(playbackId));

  if (showIframe) {
    return (
      <div className="aspect-video w-full overflow-hidden bg-black">
        <iframe
          key={playbackId}
          src={`https://iframe.videodelivery.net/${playbackId}?autoplay=false&controls=true&muted=false`}
          className="h-full w-full"
          style={{ border: 0 }}
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
          allowFullScreen
          title={`${match.homeTeam} vs ${match.awayTeam} — ${match.competition}`}
        />
      </div>
    );
  }

  const isProcessing = match.status === "PROCESSING";
  const isScheduled = match.status === "SCHEDULED";
  return (
    <div className="pitch-lines relative flex aspect-video w-full flex-col items-center justify-center gap-3 bg-zinc-900 px-6 text-center">
      {isProcessing ? (
        <Loader2 className="h-10 w-10 animate-spin text-sky-400" />
      ) : (
        <Radio className={`h-10 w-10 ${match.status === "LIVE" ? "text-red-500" : "text-zinc-500"}`} />
      )}
      <div>
        <p className="text-lg font-extrabold">
          {isScheduled
            ? "Broadcast starts at kick-off"
            : isProcessing
              ? "Replay processing…"
              : match.status === "LIVE"
                ? "Waiting for the OBS broadcast"
                : "No playback available yet"}
        </p>
        <p className="mx-auto mt-1 max-w-md text-sm text-zinc-400">
          {isScheduled ? (
            <>
              Kick-off {formatKickoff(match.kickoffTime)}. The broadcaster goes live from OBS Studio below —
              refresh or wait here and the stream will appear automatically.
            </>
          ) : isProcessing ? (
            "The stream has ended and Cloudflare is encoding the full-match replay. This page flips to REPLAY automatically when processing finishes."
          ) : (
            "This match is using demo credentials (no Cloudflare account configured), so there is no video to embed yet. Add CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN, then stream from OBS — see the Broadcaster Dashboard."
          )}
        </p>
      </div>
      {isScheduled && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-1 text-xs font-semibold text-zinc-300">
          <CalendarClock className="h-3.5 w-3.5" /> {formatKickoff(match.kickoffTime)}
          {match.venue ? ` · ${match.venue}` : ""}
        </span>
      )}
    </div>
  );
}
