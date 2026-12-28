import type { Metadata } from "next";
import Link from "next/link";
import { Gauge, Home, Radio } from "lucide-react";
import { isCloudflareConfigured } from "@/lib/cloudflare";
import "./globals.css";

export const metadata: Metadata = {
  title: "SportStream Live — Football, Live from OBS",
  description:
    "Live football streaming powered by OBS Studio and Cloudflare Stream Live Inputs: low-latency HLS playback and automatic full-match replays.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const demo = !isCloudflareConfigured();
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        <header className="sticky top-0 z-40 border-b border-zinc-800 bg-zinc-950/85 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950">
                <Radio className="h-5 w-5" strokeWidth={2.4} />
              </span>
              <span className="leading-tight">
                <span className="block text-base font-extrabold tracking-tight">
                  SportStream <span className="text-emerald-400">Live</span>
                </span>
                <span className="block text-[11px] font-medium uppercase tracking-widest text-zinc-500">
                  OBS → Cloudflare → Fans
                </span>
              </span>
            </Link>
            <nav className="flex items-center gap-1.5 sm:gap-3">
              {demo && (
                <span
                  className="hidden rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-300 sm:block"
                  title="CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN are not set — placeholder stream credentials are being generated."
                >
                  Demo mode
                </span>
              )}
              <Link
                href="/"
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
              >
                <Home className="h-4 w-4" /> <span className="hidden sm:inline">Match Center</span>
              </Link>
              <Link
                href="/dashboard"
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Gauge className="h-4 w-4" /> <span className="hidden sm:inline">Broadcaster Dashboard</span>
                <span className="sm:hidden">Dashboard</span>
              </Link>
            </nav>
          </div>
        </header>

        <main>{children}</main>

        <footer className="border-t border-zinc-800 py-8">
          <div className="mx-auto max-w-7xl px-4 text-center text-xs text-zinc-500 sm:px-6">
            SportStream Live MVP — Next.js · Prisma/SQLite · Cloudflare Stream Live Inputs (RTMPS ingest,
            low-latency HLS, automatic recording). Stream keys are never exposed to public clients.
          </div>
        </footer>
      </body>
    </html>
  );
}
