import { STATUS_LABELS, type MatchStatus } from "@/lib/matches";

const STYLES: Record<MatchStatus, string> = {
  LIVE: "bg-red-600 text-white",
  SCHEDULED: "bg-amber-400 text-zinc-950",
  PROCESSING: "bg-sky-500 text-white",
  REPLAY: "bg-emerald-500 text-zinc-950",
  FINISHED: "bg-zinc-700 text-zinc-200",
  CANCELLED: "bg-zinc-800 text-zinc-400",
};

export function StatusBadge({ status, className = "" }: { status: MatchStatus; className?: string }) {
  const pulsing = status === "LIVE" || status === "PROCESSING";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-extrabold tracking-wider ${STYLES[status]} ${className}`}
    >
      {pulsing && <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-current" />}
      {STATUS_LABELS[status]}
    </span>
  );
}
