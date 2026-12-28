import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { checkAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeMatch, updateScoreSchema } from "@/lib/matches";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/matches/[id]/score  (POST also accepted)
 * Live score & period controller, called by the broadcaster dashboard:
 *   { "homeGoals": 2, "awayGoals": 1, "period": "SECOND_HALF" }
 * The watch page polls GET /api/matches/[id] and reflects changes within a
 * few seconds (see README "Realtime notes" for the SSE/WebSocket upgrade).
 */
async function handle(request: Request, { params }: Ctx) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  const { id } = await params;
  try {
    const body = await request.json().catch(() => null);
    const input = updateScoreSchema.parse(body);
    const existing = await prisma.match.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    const match = await prisma.match.update({ where: { id }, data: input });
    return NextResponse.json({ match: serializeMatch(match) });
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: "Validation failed", details: err.flatten() }, { status: 400 });
    }
    console.error("[score]", err);
    return NextResponse.json({ error: "Failed to update score" }, { status: 500 });
  }
}

export const PATCH = handle;
export const POST = handle;
