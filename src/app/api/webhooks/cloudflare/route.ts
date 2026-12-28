import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isCloudflareConfigured } from "@/lib/cloudflare";
import { applyCloudflareEvent } from "@/lib/match-service";
import {
  normalizeCloudflareEvent,
  verifySharedSecret,
  verifyStreamSignature,
} from "@/lib/webhook";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/cloudflare
 *
 * Single endpoint for BOTH Cloudflare webhook dialects (see lib/webhook.ts):
 *  1. Stream video-processing webhook → `Webhook-Signature: time=…,sig1=…`
 *     HMAC-SHA256(secret, "<time>.<rawBody>"), verified with a 5-min window.
 *     Fires when a recording is ready → match transitions to REPLAY.
 *  2. Notifications webhook (`cf-webhook-auth` shared secret) carrying
 *     live_input.connected / live_input.disconnected → LIVE / PROCESSING.
 *
 * Security policy:
 *  - Signature/secret configured → invalid or missing credentials = 401.
 *  - Nothing configured AND Cloudflare not configured (demo mode) →
 *    unsigned requests are accepted so the dashboard "simulate OBS" buttons
 *    work locally. `signatureValid` is recorded as false in the audit log.
 *  - Cloudflare configured but secret missing → 500 (misconfiguration) rather
 *    than silently trusting anyone who can reach the endpoint.
 *
 * Always returns 2xx for well-formed, verified events — including unknown
 * event types — because Cloudflare retries aggressively on non-2xx.
 */
export async function POST(request: Request) {
  const rawBody = await request.text(); // MUST be read before any JSON parsing.
  const streamSecret = process.env.CLOUDFLARE_WEBHOOK_SECRET || "";
  const notificationsSecret = process.env.CLOUDFLARE_NOTIFICATIONS_SECRET || streamSecret;
  const sigHeader = request.headers.get("webhook-signature");
  const cfAuthHeader = request.headers.get("cf-webhook-auth");
  const demoMode = !isCloudflareConfigured() && !streamSecret;

  let signatureValid = false;
  let verified = false;

  if (sigHeader) {
    if (!streamSecret) {
      if (!demoMode) {
        return NextResponse.json({ error: "CLOUDFLARE_WEBHOOK_SECRET is not configured" }, { status: 500 });
      }
    } else if (verifyStreamSignature({ secret: streamSecret, signatureHeader: sigHeader, rawBody })) {
      verified = true;
      signatureValid = true;
    }
  } else if (cfAuthHeader) {
    if (!notificationsSecret) {
      if (!demoMode) {
        return NextResponse.json(
          { error: "CLOUDFLARE_NOTIFICATIONS_SECRET / CLOUDFLARE_WEBHOOK_SECRET is not configured" },
          { status: 500 }
        );
      }
    } else if (verifySharedSecret(cfAuthHeader, notificationsSecret)) {
      verified = true;
      signatureValid = true;
    }
  } else if (!demoMode) {
    // Unsigned request while real secrets are expected → reject.
    return NextResponse.json({ error: "Missing webhook signature" }, { status: 401 });
  }

  if ((sigHeader || cfAuthHeader) && !verified && !demoMode) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }
  if ((sigHeader || cfAuthHeader) && !verified && demoMode) {
    // Demo simulator sends no credentials; accept but flag in the audit log.
    verified = true;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const event = normalizeCloudflareEvent(payload);
  const applied = await applyCloudflareEvent(event).catch((err) => {
    console.error("[webhook] applyCloudflareEvent failed:", err);
    return { matched: false, action: "error applying event", matchId: null, status: null };
  });

  // Audit trail (best effort — never fail the webhook because logging did).
  await prisma.webhookEvent
    .create({
      data: {
        type: event.type,
        signatureValid,
        liveInputId: event.liveInputId,
        videoUid: event.videoUid,
        matchId: applied.matchId,
        action: applied.action,
        rawBody: rawBody.slice(0, 20_000),
      },
    })
    .catch(() => undefined);

  return NextResponse.json({
    ok: true,
    event: event.type,
    signatureValid,
    demoMode,
    ...applied,
  });
}
