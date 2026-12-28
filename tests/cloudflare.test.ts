import { describe, expect, it } from "vitest";
import {
  buildCreateLiveInputBody,
  parseLiveInputResponse,
} from "../src/lib/cloudflare";
import { playbackIdFor, serializeMatch } from "../src/lib/matches";

describe("buildCreateLiveInputBody", () => {
  it("requests automatic recording + low latency when autoRecord is on", () => {
    const body = buildCreateLiveInputBody({ name: "A vs B", matchId: "m1", autoRecord: true });
    expect(body.recording).toMatchObject({ mode: "automatic" });
    expect(body.preferLowLatency).toBe(true);
    expect(body.meta).toMatchObject({ name: "A vs B", matchId: "m1" });
  });
  it("disables recording and LL-HLS when autoRecord is off (LL-HLS requires automatic)", () => {
    const body = buildCreateLiveInputBody({ name: "A vs B", autoRecord: false });
    expect(body.recording).toMatchObject({ mode: "off" });
    expect(body.preferLowLatency).toBe(false);
  });
});

describe("parseLiveInputResponse", () => {
  it("extracts uid, rtmps url/key and playback manifests", () => {
    const parsed = parseLiveInputResponse({
      uid: "abc123",
      rtmps: { url: "rtmps://live.cloudflare.com:443/live/", streamKey: "key-xyz" },
      playback: { hls: "https://…/abc123/manifest/video.m3u8", dash: "https://…/abc123/manifest/video.mpd" },
    });
    expect(parsed.liveInputId).toBe("abc123");
    expect(parsed.streamKey).toBe("key-xyz");
    expect(parsed.playbackHls).toContain("m3u8");
  });
  it("throws when the response has no uid or no stream key", () => {
    expect(() => parseLiveInputResponse({ rtmps: { streamKey: "k" } })).toThrow();
    expect(() => parseLiveInputResponse({ uid: "u" })).toThrow();
  });
});

describe("serializeMatch", () => {
  const row: any = {
    id: "m1", homeTeam: "A", awayTeam: "B", competition: "League", venue: null,
    kickoffTime: new Date(), status: "LIVE", period: "FIRST_HALF",
    homeGoals: 1, awayGoals: 0, autoRecord: true,
    liveInputId: "input1", rtmpsUrl: "rtmps://…", streamKey: "SUPERSECRET",
    playbackHls: null, playbackDash: null, replayVideoId: null, thumbnailUrl: null,
    createdAt: new Date(), updatedAt: new Date(),
  };
  it("never exposes the stream key publicly", () => {
    const pub = serializeMatch(row);
    expect(pub.streamKey).toBeUndefined();
    expect(pub.rtmpsUrl).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain("SUPERSECRET");
  });
  it("includes credentials only when explicitly requested", () => {
    const adm = serializeMatch(row, { includeCredentials: true });
    expect(adm.streamKey).toBe("SUPERSECRET");
  });
});

describe("playbackIdFor", () => {
  it("uses replayVideoId for replays and liveInputId while live", () => {
    expect(playbackIdFor({ status: "REPLAY", liveInputId: "in1", replayVideoId: "vid1" })).toBe("vid1");
    expect(playbackIdFor({ status: "LIVE", liveInputId: "in1", replayVideoId: null })).toBe("in1");
    expect(playbackIdFor({ status: "SCHEDULED", liveInputId: "in1", replayVideoId: null })).toBeNull();
  });
});
