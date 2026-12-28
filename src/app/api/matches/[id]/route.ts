import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { checkAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteMatch } from "@/lib/match-service";
import { serializeMatch, updateMatchSchema } from "@/lib/matches";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/matches/[id] — public-safe (no stream key). Polled by the watch page. */
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const match = await prisma.match.findUnique({ where: { id } });
  if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  return NextResponse.json({ match: serializeMatch(match) });
}

/** PATCH /api/matches/[id] — admin: edit fixture fields / status / period / score. */
export async function PATCH(request: Request, { params }: Ctx) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  const { id } = await params;
  try {
    const body = await request.json().catch(() => null);
    const input = updateMatchSchema.parse(body);
    const existing = await prisma.match.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    const match = await prisma.match.update({ where: { id }, data: input });
    return NextResponse.json({ match: serializeMatch(match, { includeCredentials: true }) });
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: "Validation failed", details: err.flatten() }, { status: 400 });
    }
    console.error("[PATCH /api/matches/[id]]", err);
    return NextResponse.json({ error: "Failed to update match" }, { status: 500 });
  }
}

/** DELETE /api/matches/[id] — admin. Also deletes the Cloudflare live input (best effort). */
export async function DELETE(request: Request, { params }: Ctx) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  const { id } = await params;
  const deleted = await deleteMatch(id);
  if (!deleted) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
