import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { chatMessageSchema } from "@/lib/matches";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function serialize(m: { id: string; author: string; message: string; createdAt: Date }) {
  return { id: m.id, author: m.author, message: m.message, createdAt: m.createdAt.toISOString() };
}

/**
 * GET  /api/matches/[id]/chat — latest 100 messages, oldest→newest.
 * POST /api/matches/[id]/chat { author, message } — fan chat (no auth in MVP;
 * add rate-limiting/moderation before public launch — see README).
 * The client polls GET every ~3s; swap for SSE/WebSocket at scale.
 */
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const match = await prisma.match.findUnique({ where: { id }, select: { id: true } });
  if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  const rows = await prisma.chatMessage.findMany({
    where: { matchId: id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json({ messages: rows.reverse().map(serialize) });
}

export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    const body = await request.json().catch(() => null);
    const input = chatMessageSchema.parse(body);
    const match = await prisma.match.findUnique({ where: { id }, select: { id: true } });
    if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    const created = await prisma.chatMessage.create({ data: { matchId: id, ...input } });
    return NextResponse.json({ message: serialize(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: "Validation failed", details: err.flatten() }, { status: 400 });
    }
    console.error("[chat POST]", err);
    return NextResponse.json({ error: "Failed to post message" }, { status: 500 });
  }
}
