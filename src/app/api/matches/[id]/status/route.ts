import { NextResponse } from "next/server";
import { checkAdmin } from "@/lib/auth";
import { CloudflareError, getLiveInputTelemetry } from "@/lib/cloudflare";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/matches/[id]/status
 * Live ingest telemetry for the dashboard's Camera Rig monitor (polled every
 * 10s). Server-side proxy for Cloudflare:
 *   GET /accounts/{account_id}/stream/live_inputs/{liveInputId}
 *   + GET /accounts/{account_id}/stream/live_inputs/{liveInputId}/videos
 *     (active "live-inprogress" video → input.width/height resolution)
 * Returns normalised telemetry: CONNECTED/RECONNECTING/DISCONNECTED, raw
 * Cloudflare status string, resolution, framerate/bitrate when Cloudflare
 * exposes them, and a bitrate-health grade vs the 6–8 Mbps rig target.
 * In demo mode returns labelled synthetic telemetry derived from match status.
 * Gated by ADMIN_API_TOKEN when configured (dashboard sends x-admin-token).
 */
export async function GET(request: Request, { params }: Ctx) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  const { id } = await params;
  const match = await prisma.match.findUnique({
    where: { id },
    select: { id: true, status: true, liveInputId: true },
  });
  if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  try {
    const telemetry = await getLiveInputTelemetry(match.liveInputId, match.status);
    return NextResponse.json({ matchId: match.id, matchStatus: match.status, telemetry });
  } catch (err) {
    if (err instanceof CloudflareError) {
      return NextResponse.json(
        {
          error: `Cloudflare API error: ${err.message}`,
          matchId: match.id,
          matchStatus: match.status,
          telemetry: {
            liveInputId: match.liveInputId,
            connectionState: "UNKNOWN",
            rawStatus: null,
            enabled: null,
            width: null,
            height: null,
            resolutionLabel: null,
            framerate: null,
            bitrateKbps: null,
            audioBitrateKbps: null,
            activeVideoId: null,
            activeVideoState: null,
            bitrateHealth: "UNKNOWN",
            source: "error",
            checkedAt: new Date().toISOString(),
          },
        },
        { status: 502 }
      );
    }
    console.error("[GET /api/matches/[id]/status]", err);
    return NextResponse.json({ error: "Failed to fetch ingest status" }, { status: 500 });
  }
}
