import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { checkAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { overlayUpdateSchema, serializeMatch } from "@/lib/matches";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/matches/[id]/overlay   (POST also accepted)
 * Producer overlay control: { "showWebScoreboard": false } hides the watch
 * page's HTML scoreboard banner (use when OBS is already burning a TV-style
 * scoreboard graphic into the video feed); true shows it again. The watch
 * page polls GET /api/matches/[id] and reflects the change within seconds.
 */
async function handle(request: Request, { params }: Ctx) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  const { id } = await params;
  try {
    const body = await request.json().catch(() => null);
    const input = overlayUpdateSchema.parse(body);
    const existing = await prisma.match.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    const match = await prisma.match.update({ where: { id }, data: input });
    return NextResponse.json({ match: serializeMatch(match) });
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: "Validation failed", details: err.flatten() }, { status: 400 });
    }
    console.error("[overlay]", err);
    return NextResponse.json({ error: "Failed to update overlay" }, { status: 500 });
  }
}

export const PATCH = handle;
export const POST = handle;
