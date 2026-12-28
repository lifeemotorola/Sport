import { describe, expect, it } from "vitest";
import {
  assessBitrateHealth,
  normalizeLiveInputTelemetry,
  resolutionLabelFor,
} from "../src/lib/cloudflare";
import { overlayUpdateSchema, serializeMatch } from "../src/lib/matches";

const CHECKED = "2026-01-01T00:00:00.000Z";

describe("normalizeLiveInputTelemetry", () => {
  it("maps Cloudflare status 'connected' + active video input to CONNECTED/1080p", () => {
    const t = normalizeLiveInputTelemetry(
      { uid: "input1", status: "connected", enabled: true },
      { uid: "vid1", status: { state: "live-inprogress" }, input: { width: 1920, height: 1080 } },
      { checkedAt: CHECKED }
    );
    expect(t.connectionState).toBe("CONNECTED");
    expect(t.rawStatus).toBe("connected");
    expect(t.resolutionLabel).toBe("1920×1080 · 1080p");
    expect(t.activeVideoId).toBe("vid1");
    // Cloudflare does not document fps/bitrate here — honestly reported as null.
    expect(t.framerate).toBeNull();
    expect(t.bitrateKbps).toBeNull();
    expect(t.bitrateHealth).toBe("UNKNOWN");
    expect(t.source).toBe("cloudflare");
  });

  it("maps client_disconnect / failed states to DISCONNECTED", () => {
    for (const raw of ["client_disconnect", "failed_to_connect", "ttl_exceeded"]) {
      const t = normalizeLiveInputTelemetry({ uid: "i", status: raw }, null, { checkedAt: CHECKED });
      expect(t.connectionState).toBe("DISCONNECTED");
      expect(t.resolutionLabel).toBeNull();
    }
  });

  it("maps reconnecting and falls back to active-video state when status is null", () => {
    expect(
      normalizeLiveInputTelemetry({ uid: "i", status: "reconnecting" }, null, { checkedAt: CHECKED }).connectionState
    ).toBe("RECONNECTING");
    const t = normalizeLiveInputTelemetry(
      { uid: "i", status: null },
      { uid: "v", status: { state: "live-inprogress" }, input: { width: 1280, height: 720, framerate: 30 } },
      { checkedAt: CHECKED }
    );
    expect(t.connectionState).toBe("CONNECTED");
    expect(t.resolutionLabel).toBe("1280×720 · 720p");
    expect(t.framerate).toBe(30);
  });

  it("surfaces bitrate/framerate when Cloudflare returns them (alias-tolerant)", () => {
    const t = normalizeLiveInputTelemetry(
      { uid: "i", status: "connected" },
      {
        uid: "v",
        status: { state: "live-inprogress" },
        input: { width: 1920, height: 1080, fps: 60, videoBitrateKbps: 7400, audioBitrateKbps: 160 },
      },
      { checkedAt: CHECKED }
    );
    expect(t.framerate).toBe(60);
    expect(t.bitrateKbps).toBe(7400);
    expect(t.audioBitrateKbps).toBe(160);
    expect(t.bitrateHealth).toBe("EXCELLENT");
  });
});

describe("assessBitrateHealth (1080p60 rig target 6–8 Mbps)", () => {
  it("grades thresholds", () => {
    expect(assessBitrateHealth(8000, "CONNECTED")).toBe("EXCELLENT");
    expect(assessBitrateHealth(6000, "CONNECTED")).toBe("EXCELLENT");
    expect(assessBitrateHealth(5000, "CONNECTED")).toBe("GOOD");
    expect(assessBitrateHealth(3000, "CONNECTED")).toBe("FAIR");
    expect(assessBitrateHealth(1200, "CONNECTED")).toBe("POOR");
    expect(assessBitrateHealth(null, "CONNECTED")).toBe("UNKNOWN");
    expect(assessBitrateHealth(7400, "DISCONNECTED")).toBe("UNKNOWN");
  });
  it("labels resolutions", () => {
    expect(resolutionLabelFor(3840, 2160)).toBe("3840×2160 · 2160p · 4K");
    expect(resolutionLabelFor(1920, 1080)).toBe("1920×1080 · 1080p");
    expect(resolutionLabelFor(null, 1080)).toBeNull();
    expect(resolutionLabelFor(1920, -1)).toBeNull();
  });
});

describe("overlay (showWebScoreboard)", () => {
  it("validates the overlay toggle payload only", () => {
    expect(overlayUpdateSchema.parse({ showWebScoreboard: false }).showWebScoreboard).toBe(false);
    expect(() => overlayUpdateSchema.parse({ showWebScoreboard: "false" })).toThrow();
    expect(() => overlayUpdateSchema.parse({})).toThrow();
  });

  const row: any = {
    id: "m1", homeTeam: "A", awayTeam: "B", competition: "League", venue: null,
    kickoffTime: new Date(), status: "LIVE", period: "FIRST_HALF",
    homeGoals: 0, awayGoals: 0, autoRecord: true,
    liveInputId: "i1", rtmpsUrl: "r", streamKey: "s",
    playbackHls: null, playbackDash: null, replayVideoId: null, thumbnailUrl: null,
    createdAt: new Date(), updatedAt: new Date(),
  };

  it("defaults to shown for rows predating the field, preserves explicit false", () => {
    expect(serializeMatch(row).showWebScoreboard).toBe(true);
    expect(serializeMatch({ ...row, showWebScoreboard: false }).showWebScoreboard).toBe(false);
    expect(serializeMatch({ ...row, showWebScoreboard: true }).showWebScoreboard).toBe(true);
  });
});
