import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { serializeMatch } from "@/lib/matches";
import { MatchWatchClient } from "@/components/MatchWatchClient";
import { FanChat } from "@/components/FanChat";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ matchId: string }>;
}): Promise<Metadata> {
  const { matchId } = await params;
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) return { title: "Match not found — SportStream Live" };
  return {
    title: `${match.homeTeam} vs ${match.awayTeam} — ${match.competition} | SportStream Live`,
    description: `Watch ${match.homeTeam} vs ${match.awayTeam} (${match.competition}) live or as a full-match replay.`,
  };
}

export default async function MatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) notFound();

  const chatRows = await prisma.chatMessage.findMany({
    where: { matchId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const initialMessages = chatRows
    .reverse()
    .map((m) => ({
      id: m.id,
      author: m.author,
      message: m.message,
      createdAt: m.createdAt.toISOString(),
    }));

  return (
    <MatchWatchClient initialMatch={serializeMatch(match)}>
      <FanChat matchId={match.id} initialMessages={initialMessages} />
    </MatchWatchClient>
  );
}
