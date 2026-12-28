import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { MATCH_STATUSES, serializeMatch, type MatchStatus } from "@/lib/matches";
import { POST as createMatch } from "./create/route";

export const dynamic = "force-dynamic";

/**
 * GET /api/matches[?status=LIVE|SCHEDULED|REPLAY|…]
 * Public-safe list: stream keys and ingest URLs are stripped.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const status = url.searchParams.get("status")?.toUpperCase();
  const where =
    status && (MATCH_STATUSES as readonly string[]).includes(status)
      ? { status: status as MatchStatus }
      : undefined;
  const matches = await prisma.match.findMany({
    where,
    orderBy: { kickoffTime: "asc" },
    take: 200,
  });
  return NextResponse.json({ matches: matches.map((m) => serializeMatch(m)) });
}

/** REST alias for POST /api/matches/create (same handler, same behaviour). */
export const POST = createMatch;
