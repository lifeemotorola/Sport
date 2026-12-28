import { NextResponse } from "next/server";
import { checkAdmin } from "@/lib/auth";
import { CloudflareError } from "@/lib/cloudflare";
import { regenerateMatchStreamKey } from "@/lib/match-service";
import { serializeMatch } from "@/lib/matches";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/matches/[id]/regenerate-key
 * Rotates the OBS stream key: provisions a fresh Cloudflare live input,
 * repoints the match at it, and deletes the old input (so the leaked/old key
 * stops working). Returns the new credentials for the dashboard OBS panel.
 */
export async function POST(request: Request, { params }: Ctx) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  const { id } = await params;
  try {
    const match = await regenerateMatchStreamKey(id);
    if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    return NextResponse.json({
      match: serializeMatch(match, { includeCredentials: true }),
      cloudflareMode: match.liveInputId?.startsWith("demo_") ? "demo" : "cloudflare",
    });
  } catch (err) {
    if (err instanceof CloudflareError) {
      return NextResponse.json({ error: `Cloudflare API error: ${err.message}` }, { status: 502 });
    }
    console.error("[regenerate-key]", err);
    return NextResponse.json({ error: "Failed to regenerate stream key" }, { status: 500 });
  }
}
