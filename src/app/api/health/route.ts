import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isCloudflareConfigured } from "@/lib/cloudflare";

export const dynamic = "force-dynamic";

export async function GET() {
  let db = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = true;
  } catch {
    db = false;
  }
  return NextResponse.json({
    ok: db,
    database: db ? "up" : "down",
    cloudflare: isCloudflareConfigured() ? "configured" : "demo-mode",
    timestamp: new Date().toISOString(),
  });
}
