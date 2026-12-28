import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { checkAdmin } from "@/lib/auth";
import { CloudflareError } from "@/lib/cloudflare";
import { createMatchWithLiveInput } from "@/lib/match-service";
import { createMatchSchema, serializeMatch } from "@/lib/matches";

export const dynamic = "force-dynamic";

/**
 * POST /api/matches/create
 * Creates a fixture AND a Cloudflare Stream live input for it:
 *   POST https://api.cloudflare.com/client/v4/accounts/{account_id}/stream/live_inputs
 *   { meta, recording: { mode: "automatic" } (when autoRecord), preferLowLatency: true }
 * Stores liveInputId / rtmpsUrl / streamKey linked to the match.
 * The response includes the stream key (caller's own credential, over TLS) so
 * the dashboard can show the OBS panel immediately. Public GETs never do.
 */
export async function POST(request: Request) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  try {
    const body = await request.json().catch(() => null);
    const input = createMatchSchema.parse(body);
    const match = await createMatchWithLiveInput(input);
    return NextResponse.json(
      {
        match: serializeMatch(match, { includeCredentials: true }),
        cloudflareMode: match.liveInputId?.startsWith("demo_") ? "demo" : "cloudflare",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.flatten() },
        { status: 400 }
      );
    }
    if (err instanceof CloudflareError) {
      return NextResponse.json(
        { error: `Cloudflare API error: ${err.message}` },
        { status: 502 }
      );
    }
    console.error("[POST /api/matches/create]", err);
    return NextResponse.json({ error: "Failed to create match" }, { status: 500 });
  }
}
