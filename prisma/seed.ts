import { prisma } from "../src/lib/prisma";

// Demo seed data — relative timestamps so the homepage always shows a LIVE
// match, upcoming fixtures and a replay, whenever you run it.
// All stream credentials are demo placeholders (demo_ prefix): the UI renders
// an honest "waiting for OBS" slate instead of a broken embed.
//
// `ensureSchema` creates the tables if they don't exist yet. This mirrors
// prisma/schema.prisma exactly (keep them in sync via `prisma migrate diff`
// when you change models) and exists so the zero-config demo works with a
// single `npm run db:seed` — no migration-engine download required. In
// production, manage schema with `prisma migrate dev` / `prisma db push`
// as usual; these IF NOT EXISTS statements are harmless no-ops then.
async function ensureSchema() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS "Match" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "homeTeam" TEXT NOT NULL,
      "awayTeam" TEXT NOT NULL,
      "competition" TEXT NOT NULL,
      "venue" TEXT,
      "kickoffTime" DATETIME NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
      "period" TEXT NOT NULL DEFAULT 'PRE_MATCH',
      "homeGoals" INTEGER NOT NULL DEFAULT 0,
      "awayGoals" INTEGER NOT NULL DEFAULT 0,
      "autoRecord" BOOLEAN NOT NULL DEFAULT true,
      "showWebScoreboard" BOOLEAN NOT NULL DEFAULT true,
      "liveInputId" TEXT,
      "rtmpsUrl" TEXT,
      "streamKey" TEXT,
      "playbackHls" TEXT,
      "playbackDash" TEXT,
      "replayVideoId" TEXT,
      "thumbnailUrl" TEXT,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Match_liveInputId_key" ON "Match"("liveInputId")`,
    `CREATE INDEX IF NOT EXISTS "Match_status_kickoffTime_idx" ON "Match"("status", "kickoffTime")`,
    `CREATE INDEX IF NOT EXISTS "Match_kickoffTime_idx" ON "Match"("kickoffTime")`,
    `CREATE TABLE IF NOT EXISTS "ChatMessage" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "matchId" TEXT NOT NULL,
      "author" TEXT NOT NULL,
      "message" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ChatMessage_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "ChatMessage_matchId_createdAt_idx" ON "ChatMessage"("matchId", "createdAt")`,
    `CREATE TABLE IF NOT EXISTS "WebhookEvent" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "type" TEXT NOT NULL,
      "signatureValid" BOOLEAN NOT NULL,
      "liveInputId" TEXT,
      "videoUid" TEXT,
      "matchId" TEXT,
      "action" TEXT,
      "rawBody" TEXT NOT NULL,
      "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS "WebhookEvent_receivedAt_idx" ON "WebhookEvent"("receivedAt")`,
    `CREATE INDEX IF NOT EXISTS "WebhookEvent_liveInputId_idx" ON "WebhookEvent"("liveInputId")`,
  ];
  for (const sql of statements) {
    await prisma.$executeRawUnsafe(sql);
  }
  // Upgrade pre-overlay databases in place (no-op duplicate error if present).
  try {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Match" ADD COLUMN "showWebScoreboard" BOOLEAN NOT NULL DEFAULT true`
    );
  } catch {
    /* column already exists */
  }
}

const hours = (h: number) => new Date(Date.now() + h * 60 * 60 * 1000);

async function main() {
  await ensureSchema();
  await prisma.chatMessage.deleteMany();
  await prisma.webhookEvent.deleteMany();
  await prisma.match.deleteMany();

  const live = await prisma.match.create({
    data: {
      id: "seed-live-arsenal-chelsea",
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      competition: "Premier League",
      venue: "Emirates Stadium",
      kickoffTime: hours(-0.75),
      status: "LIVE",
      period: "SECOND_HALF",
      homeGoals: 2,
      awayGoals: 1,
      autoRecord: true,
      liveInputId: "demo_seed_live_input_arsenal_chelsea",
      rtmpsUrl: "rtmps://live.cloudflare.com:443/live/",
      streamKey: "demo_seed_key_arsenal_chelsea_do_not_use_in_production",
    },
  });

  await prisma.match.create({
    data: {
      id: "seed-upcoming-el-clasico",
      homeTeam: "Real Madrid",
      awayTeam: "FC Barcelona",
      competition: "La Liga",
      venue: "Santiago Bernabéu",
      kickoffTime: hours(30),
      status: "SCHEDULED",
      period: "PRE_MATCH",
      autoRecord: true,
      liveInputId: "demo_seed_live_input_clasico",
      rtmpsUrl: "rtmps://live.cloudflare.com:443/live/",
      streamKey: "demo_seed_key_clasico_do_not_use_in_production",
    },
  });

  await prisma.match.create({
    data: {
      id: "seed-upcoming-bayern-dortmund",
      homeTeam: "Bayern Munich",
      awayTeam: "Borussia Dortmund",
      competition: "Bundesliga",
      venue: "Allianz Arena",
      kickoffTime: hours(54),
      status: "SCHEDULED",
      period: "PRE_MATCH",
      autoRecord: true,
      liveInputId: "demo_seed_live_input_bayern_dortmund",
      rtmpsUrl: "rtmps://live.cloudflare.com:443/live/",
      streamKey: "demo_seed_key_bayern_dortmund_do_not_use_in_production",
    },
  });

  await prisma.match.create({
    data: {
      id: "seed-replay-liverpool-city",
      homeTeam: "Liverpool",
      awayTeam: "Manchester City",
      competition: "Premier League",
      venue: "Anfield",
      kickoffTime: hours(-26),
      status: "REPLAY",
      period: "FULL_TIME",
      homeGoals: 3,
      awayGoals: 3,
      autoRecord: true,
      liveInputId: "demo_seed_live_input_liverpool_city_replay",
      rtmpsUrl: "rtmps://live.cloudflare.com:443/live/",
      streamKey: "demo_seed_key_liverpool_city_do_not_use_in_production",
      // Producer burned the scoreboard into the OBS feed for this one.
      showWebScoreboard: false,
      replayVideoId: "demo_seed_replay_video_liverpool_city",
    },
  });

  await prisma.match.create({
    data: {
      id: "seed-processing-inter-milan",
      homeTeam: "Inter",
      awayTeam: "AC Milan",
      competition: "Serie A",
      venue: "San Siro",
      kickoffTime: hours(-3),
      status: "PROCESSING",
      period: "FULL_TIME",
      homeGoals: 1,
      awayGoals: 0,
      autoRecord: true,
      liveInputId: "demo_seed_live_input_inter_milan",
      rtmpsUrl: "rtmps://live.cloudflare.com:443/live/",
      streamKey: "demo_seed_key_inter_milan_do_not_use_in_production",
      replayVideoId: "demo_seed_replay_video_inter_milan",
    },
  });

  await prisma.chatMessage.createMany({
    data: [
      { matchId: live.id, author: "NorthLondonForever", message: "COYG! That second goal was filthy 🔥" },
      { matchId: live.id, author: "BlueMondays", message: "We need fresh legs up front, this is slipping away" },
      { matchId: live.id, author: "TacticsDave", message: "Their press has completely dropped since the 60th minute" },
      { matchId: live.id, author: "NeutralNina", message: "Best match of the season so far, what a comeback arc this would be" },
    ],
  });

  console.log("Seeded 5 matches (1 LIVE, 2 SCHEDULED, 1 PROCESSING, 1 REPLAY) + chat.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
