import { NextResponse } from "next/server";
import { checkAdmin } from "@/lib/auth";
import { isCloudflareConfigured } from "@/lib/cloudflare";
import { prisma } from "@/lib/prisma";
import { serializeMatch } from "@/lib/matches";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/matches — dashboard-only list INCLUDING stream keys/RTMPS
 * URLs. Gated by ADMIN_API_TOKEN when that env var is set (see lib/auth.ts).
 */
export async function GET(request: Request) {
  const unauth = checkAdmin(request);
  if (unauth) return unauth;
  const matches = await prisma.match.findMany({
    orderBy: { kickoffTime: "desc" },
    take: 200,
  });
  return NextResponse.json({
    matches: matches.map((m) => serializeMatch(m, { includeCredentials: true })),
    cloudflare: {
      configured: isCloudflareConfigured(),
      demoMode: !isCloudflareConfigured(),
    },
    adminRequired: Boolean(process.env.ADMIN_API_TOKEN),
  });
}
