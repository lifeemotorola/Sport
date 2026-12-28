import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-24 text-center sm:px-6">
      <p className="text-6xl font-black text-zinc-800">404</p>
      <h1 className="mt-3 text-xl font-extrabold">This match has left the pitch</h1>
      <p className="mt-2 text-sm text-zinc-400">The page you’re looking for doesn’t exist or the match was deleted.</p>
      <Link
        href="/"
        className="mt-6 inline-block rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
      >
        ← Back to Match Center
      </Link>
    </div>
  );
}
