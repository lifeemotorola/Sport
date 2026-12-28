import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  normalizeCloudflareEvent,
  parseStreamSignatureHeader,
  verifySharedSecret,
  verifyStreamSignature,
} from "../src/lib/webhook";

const SECRET = "test-webhook-secret";
const BODY = JSON.stringify({ uid: "videouid123", readyToStream: true, state: "ready" });

function sign(secret: string, time: number, body: string): string {
  const sig = createHmac("sha256", secret).update(`${time}.${body}`).digest("hex");
  return `time=${time},sig1=${sig}`;
}

describe("verifyStreamSignature", () => {
  const now = 1_700_000_000;
  it("accepts a correctly signed, fresh payload", () => {
    expect(
      verifyStreamSignature({ secret: SECRET, signatureHeader: sign(SECRET, now, BODY), rawBody: BODY, nowSeconds: now })
    ).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(
      verifyStreamSignature({ secret: SECRET, signatureHeader: sign(SECRET, now, BODY), rawBody: BODY + "x", nowSeconds: now })
    ).toBe(false);
  });
  it("rejects a wrong secret", () => {
    expect(
      verifyStreamSignature({ secret: "other", signatureHeader: sign(SECRET, now, BODY), rawBody: BODY, nowSeconds: now })
    ).toBe(false);
  });
  it("rejects stale timestamps (replay window)", () => {
    expect(
      verifyStreamSignature({ secret: SECRET, signatureHeader: sign(SECRET, now - 3600, BODY), rawBody: BODY, nowSeconds: now })
    ).toBe(false);
  });
  it("rejects missing/malformed headers", () => {
    expect(verifyStreamSignature({ secret: SECRET, signatureHeader: null, rawBody: BODY })).toBe(false);
    expect(parseStreamSignatureHeader("sig1=abc")).toBeNull();
  });
});

describe("verifySharedSecret", () => {
  it("accepts exact match, rejects different lengths/values", () => {
    expect(verifySharedSecret("s3cret", "s3cret")).toBe(true);
    expect(verifySharedSecret("s3cret!", "s3cret")).toBe(false);
    expect(verifySharedSecret(null, "s3cret")).toBe(false);
  });
});

describe("normalizeCloudflareEvent", () => {
  it("parses Notifications-wrapped live_input.connected", () => {
    const e = normalizeCloudflareEvent({ data: { event_type: "live_input.connected", input_id: "input1" }, ts: 1 });
    expect(e.type).toBe("live_input.connected");
    expect(e.liveInputId).toBe("input1");
  });
  it("parses flat live_input.disconnected", () => {
    const e = normalizeCloudflareEvent({ event_type: "live_input.disconnected", liveInputId: "input2" });
    expect(e.type).toBe("live_input.disconnected");
    expect(e.liveInputId).toBe("input2");
  });
  it("parses video.live_input.recorded with video uid", () => {
    const e = normalizeCloudflareEvent({ event_type: "video.live_input.recorded", input_id: "in3", video_uid: "vid3" });
    expect(e.type).toBe("video.live_input.recorded");
    expect(e.videoUid).toBe("vid3");
    expect(e.liveInputId).toBe("in3");
  });
  it("parses the Stream processing-webhook shape (uid + readyToStream)", () => {
    const e = normalizeCloudflareEvent({ uid: "vid9", readyToStream: true, state: "ready" });
    expect(e.type).toBe("video.live_input.recorded");
    expect(e.videoUid).toBe("vid9");
    expect(e.readyToStream).toBe(true);
    expect(e.processingState).toBe("ready");
  });
  it("returns unknown for unrelated payloads", () => {
    expect(normalizeCloudflareEvent({ hello: "world" }).type).toBe("unknown");
  });
});
