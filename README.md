# SportStream Live ⚽📡 — Pro Broadcast Edition

A production-ready MVP for a **live football (soccer) streaming platform**:

**OBS Studio** (RTMPS) → **Cloudflare Stream Live Inputs** (low-latency HLS + automatic recording) → **Next.js app** (match centre, broadcaster dashboard, watch pages with live scoreboard + fan chat).

- **Frontend:** Next.js (App Router), React, Tailwind CSS, Lucide icons
- **Backend:** Next.js API routes
- **Database:** Prisma ORM + SQLite (via the LibSQL driver adapter — see [Database](#database))
- **Video:** [Cloudflare Stream Live Inputs](https://developers.cloudflare.com/stream/stream-live/start-stream-live/) — RTMPS ingest, LL-HLS playback, automatic VOD recording for full-match replays

---

## Architecture at a glance

```
 OBS Studio ──RTMPS──▶ Cloudflare Stream Live Input ──LL-HLS──▶ iframe player (watch page)
                            │  ▲                                      ▲
                            │  └────────── playback id = liveInputId ─┘
                            │
        live_input.connected/disconnected (Notifications webhook)
        video.ready / recorded            (Stream webhook, HMAC-signed)
                            ▼
                    POST /api/webhooks/cloudflare
                            │
                            ▼
                    Prisma ──▶ Match status: SCHEDULED → LIVE → PROCESSING → REPLAY
```

**Pro rig additions:** a **Live Ingest Telemetry Monitor** (10s polling of Cloudflare ingest status — signal lock, incoming resolution, framerate/bitrate health) and a **"Show Web Scoreboard" overlay toggle** (hide the webpage banner when OBS is already burning a TV-style graphic into the feed).

**Demo mode (important):** if `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` are not set, the app still runs end-to-end but generates clearly-labelled **placeholder** credentials (`demo_…` ids/keys, "DEMO MODE" banners, a "waiting for OBS" player slate). This lets you explore every screen — and simulate webhook events from the dashboard — with zero Cloudflare setup. Add real env vars and the same code calls the Cloudflare API for real ([details](#demo-mode-vs-live-mode)).

---

## Quick start

### 1. Install & configure

```bash
npm install
cp .env.example .env      # defaults work as-is for demo mode (SQLite + demo credentials)
```

`npm install` runs `prisma generate` via a small wrapper (`scripts/prisma-generate.mjs`) so generation also succeeds on networks that can't reach Prisma's binary CDN — the generated client-engine build needs no native binaries.

### 2. Create + seed the database

```bash
npm run db:seed           # creates tables if needed, loads 5 demo matches + chat
```

(For schema-managed setup instead: `npx prisma db push` or `npx prisma migrate dev`, then `npm run db:seed`.)

### 3. Run

```bash
npm run dev               # http://localhost:3000
```

Then open:

| Page | What |
|---|---|
| `/` | Match Centre — **Live Matches**, **Upcoming Fixtures**, **Full Match Replays (VOD)** (plus a "REPLAY PROCESSING" strip) |
| `/dashboard` | Broadcaster / League Admin Dashboard |
| `/match/[matchId]` | Watch page — player, live scoreboard, fan chat |

The seed data gives you one LIVE match (Arsenal 2–1 Chelsea), two upcoming fixtures, one replay (overlay OFF, as if the rig burned in its own graphic) and one processing replay — click around, post in chat, then try the dashboard's **Simulate Cloudflare Webhook** buttons to watch a match move `SCHEDULED → LIVE → PROCESSING → REPLAY`.

---

## Going live with Cloudflare + OBS

### Step 1 — Cloudflare account id & API token

1. Enable the **Stream** subscription on your Cloudflare account.
2. **Account ID:** Cloudflare dashboard → your account → Overview (or the ID in the URL `dash.cloudflare.com/<ACCOUNT_ID>/stream`).
3. **API token:** My Profile → API Tokens → Create Token → use the **"Edit Cloudflare Stream"** template (Account · Cloudflare Stream · Edit), or a custom token with that permission.

Put both in `.env`:

```bash
CLOUDFLARE_ACCOUNT_ID="<your-account-id>"
CLOUDFLARE_API_TOKEN="<your-token>"
```

Creating a match in the dashboard now calls:

```
POST https://api.cloudflare.com/client/v4/accounts/{account_id}/stream/live_inputs
Authorization: Bearer <CLOUDFLARE_API_TOKEN>
{
  "meta": { "name": "Arsenal vs Chelsea — Premier League", "matchId": "<uuid>" },
  "enabled": true,
  "preferLowLatency": true,
  "recording": { "mode": "automatic", "timeoutSeconds": 0, "hideLiveViewerCount": false, "requireSignedURLs": false }
}
```

With **Auto-Record** off, `recording.mode` becomes `"off"` (and `preferLowLatency` is disabled — LL-HLS requires automatic recording, per Cloudflare's docs). The `uid`, `rtmps.url` and `rtmps.streamKey` from the response are stored on the match. Those credentials show **only** in the dashboard's OBS panel — public APIs never expose the stream key (see `serializeMatch` in `src/lib/matches.ts`).

### Step 2 — Register the webhooks (both dialects, one endpoint)

Cloudflare Stream actually has two webhook systems; this app's single endpoint `POST /api/webhooks/cloudflare` accepts both:

**A) Stream video webhook → "recording ready" events** (authenticated with `Webhook-Signature: time=…,sig1=<HMAC-SHA256(secret, "<time>.<rawBody>")>`):

```bash
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/stream/webhook" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  -d '{ "notificationUrl": "https://YOUR-DOMAIN.example.com/api/webhooks/cloudflare" }'
```

The response contains the webhook **`secret`** → put it in `.env` as `CLOUDFLARE_WEBHOOK_SECRET`. This fires when a recorded video finishes processing (`readyToStream: true, state: "ready"`) — that's the event that flips a match to **REPLAY** with the VOD attached.

**B) Notifications webhook → `live_input.connected` / `live_input.disconnected`** (authenticated with a shared secret in the `cf-webhook-auth` header):

1. Cloudflare dashboard → **Notifications** (Platform Notifications) → create a Webhook destination pointing at the same URL, keep the generated secret.
2. Add a notification for **Stream Live** events (`live_input.connected`, `live_input.disconnected`) — optionally scoped to specific live input IDs.
3. Put that destination secret in `.env` as `CLOUDFLARE_NOTIFICATIONS_SECRET` (or leave it empty to reuse the Stream webhook secret for this header).

Signature verification details (5-minute replay window, timing-safe compare, raw-body HMAC) live in `src/lib/webhook.ts`, with unit tests in `tests/webhook.test.ts`.

> ⚠️ Cloudflare cannot POST to `localhost`. For local testing, expose your dev server with a tunnel, e.g. `cloudflared tunnel --url http://localhost:3000` (or ngrok), then register the public `https://<tunnel>/api/webhooks/cloudflare` URL. Every received event is also written to the `WebhookEvent` table for debugging.

### Step 3 — Broadcast from OBS Studio

1. **Dashboard** (`/dashboard`) → create the fixture (teams, competition, kick-off, Auto-Record on).
2. Copy **Server URL** and **Stream Key** from the match's **OBS Connection** panel (Show/Hide + Copy buttons).
3. OBS → **Settings → Stream**: Service = **Custom…**, paste Server + Stream Key.
4. Press **Start Streaming**. Within seconds: Cloudflare sees the encoder → `live_input.connected` webhook (or your next page poll) flips the match to **LIVE** and fans see the broadcast.
5. Control the score/period from the dashboard's **Live Score & Match Controller** — the watch-page scoreboard updates within a few seconds.
6. Press **Stop Streaming**. With Auto-Record on, the match moves to **PROCESSING**, then the "recording ready" webhook attaches the replay VOD and the match becomes **REPLAY** automatically.

### Multi-camera production rig wiring

```
Camera 1 (wide) ──SDI──┐
Camera 2 (close) ─SDI──┤
Camera 3 (bench) ─HDMI─┤→ capture cards / NDI → OBS scenes (one per angle)
GFX / scoreboard ──────┤   Studio Mode: Preview ⇄ Program cutting
Commentary audio ──────┘   ONE Program output → encoder (1080p60 CBR) → RTMPS → Cloudflare
ISO recorders (per-camera, local) ── safety copies, independent of the stream
```

- **Switch angles in OBS Studio Mode** (Preview/Program) — only the Program feed is encoded and streamed; never run one encoder per camera.
- **Monitoring:** OBS Multiview shows every angle; the dashboard **Telemetry Monitor** confirms Cloudflare sees a locked 1080p60 signal.
- **Audio:** embed commentary/ambient into the Program feed (AAC 160 kbps) — Cloudflare Stream Live accepts H.264 + AAC (ADTS).
- **ISO recordings:** record each camera separately (OBS per-source recording or capture-device ISOs) so missed cuts can be re-edited in the replay workflow.
- **Network:** wired Ethernet from the rig; sustained uplink ≥ 2× your 6–8 Mbps encoder bitrate; bonded cellular/second ISP as failover. A hot-standby OBS machine should hold the *same* credentials but only start streaming on failover — two encoders pushing the same key at once will fight over one ingest.
- **Pre-flight checklist:** telemetry shows **CONNECTED** + **1920×1080**, OBS stats show ~60 fps with dropped frames ≈ 0, bitrate steady in the 6–8 Mbps band, then toggle **Show Web Scoreboard OFF** if your OBS scene already carries the graphic.

### Recommended OBS settings (1080p60 football)

| Setting | Value | Why |
|---|---|---|
| Canvas / Output resolution | 1920×1080 | Broadcast standard |
| Frame rate | 60 fps | Fast-paced sport stays smooth |
| Bitrate | **6000–8000 kbps**, **CBR** | Stable quality for motion-heavy football |
| Keyframe interval | **2 s** | Required range for low-latency HLS |
| **B-frames** | **0 / off** | B-frames are incompatible with LL-HLS (cause jitter) |
| Encoder | NVENC / AMF / QuickSync / x264, preset ≈ Fast | Headroom for 60 fps encoding |
| Latency profile | "Ultra low" (Stream settings) | Lowest glass-to-glass delay |
| Audio | AAC 160 kbps, 44.1/48 kHz | Commentary clarity |
| Ingest | RTMPS over RTMP(S) | Prefer RTMP endpoint; SRT also supported by Cloudflare |

(These match Cloudflare's own LL-HLS guidance: CBR over VBR, GOP 2–4 s, B-frames off, RTMP preferred.)

---

## Features map

| Spec | Where |
|---|---|
| Home / Match Centre with Live / Upcoming / Replays, cards linking to `/match/[id]` | `src/app/page.tsx`, `src/components/MatchCard.tsx` |
| Create-fixture form (teams, league, kick-off, auto-record toggle) | `src/app/dashboard/page.tsx` |
| OBS key generation via Cloudflare `POST …/stream/live_inputs` (`recording.automatic`, `preferLowLatency`) | `src/app/api/matches/create/route.ts`, `src/lib/cloudflare.ts`, `src/lib/match-service.ts` |
| Camera Rig & OBS Connection Panel — RTMPS server URL + stream key, show/hide, copy, regenerate | `src/components/ObsConnectionPanel.tsx` |
| **Live Ingest Telemetry Monitor** — 10s poll of `GET /api/matches/[id]/status`: CONNECTED/DISCONNECTED, incoming resolution, framerate, bitrate health | `src/components/IngestTelemetry.tsx`, `getLiveInputTelemetry` in `src/lib/cloudflare.ts` |
| **"Show Web Scoreboard" toggle** — hide the watch-page HTML banner when OBS burns in its own graphic | Dashboard overlay switch + `PATCH /api/matches/[id]/overlay` + conditional banner in `MatchWatchClient` |
| Live score + period controller (1st Half / Half Time / 2nd Half / Full Time) | Dashboard + `PATCH /api/matches/[id]/score` |
| Webhook receiver with signature verification + `connected → LIVE`, `recorded → REPLAY (+videoUid)` | `src/app/api/webhooks/cloudflare/route.ts`, `src/lib/webhook.ts`, `applyCloudflareEvent` in `src/lib/match-service.ts` |
| Watch page — Cloudflare player iframe, scoreboard banner, fan-chat sidebar | `src/app/match/[matchId]/page.tsx`, `StreamPlayer`, `Scoreboard`, `FanChat` |

**Match status lifecycle:** `SCHEDULED → LIVE → PROCESSING → REPLAY` (with `FINISHED` for no-record/live-only ends or processing errors, `CANCELLED` for admin cancellations). Transitions are idempotent — duplicate/out-of-order webhook deliveries converge safely. When a "recorded" webhook carries only the video uid (Stream processing webhook), the app resolves the owning match via the stored `replayVideoId`, the live-input `meta.matchId`, or by asking Cloudflare which input recorded it (`GET …/live_inputs/{id}/videos`).

---

## API reference

| Method & path | Auth | Description |
|---|---|---|
| `GET /api/health` | – | DB + Cloudflare-config status |
| `GET /api/matches?status=LIVE\|SCHEDULED\|REPLAY\|…` | public | Match list (**no stream keys**) |
| `POST /api/matches/create` (alias `POST /api/matches`) | admin* | Create fixture + Cloudflare live input; returns credentials once |
| `GET /api/matches/[id]` | public | One match (no stream key) — polled by watch page |
| `PATCH /api/matches/[id]` | admin* | Edit fixture fields/status/score/period |
| `DELETE /api/matches/[id]` | admin* | Delete match (+ best-effort Cloudflare live-input delete) |
| `PATCH\|POST /api/matches/[id]/score` | admin* | `{ homeGoals?, awayGoals?, period? }` |
| `GET /api/matches/[id]/status` | admin* | Live ingest telemetry (Cloudflare live-input status + active video): connection state, resolution, framerate/bitrate when exposed, bitrate health — polled every 10s by the dashboard |
| `PATCH\|POST /api/matches/[id]/overlay` | admin* | `{ showWebScoreboard: boolean }` — producer overlay toggle for the watch-page banner |
| `POST /api/matches/[id]/regenerate-key` | admin* | Rotate key: new live input provisioned, old one deleted |
| `GET /api/admin/matches` | admin* | Dashboard list **including** credentials + demo/cloudflare mode |
| `GET\|POST /api/matches/[id]/chat` | public | Fan chat (latest 100; POST `{ author, message }`) |
| `POST /api/webhooks/cloudflare` | signed† | Cloudflare webhook receiver (both dialects) |

\* *admin* = required only when `ADMIN_API_TOKEN` is set (send `x-admin-token: <token>`; the dashboard has a field for it, stored in `localStorage`). With no token configured the dashboard APIs are open — fine for local/demo, **set a real auth system before public deployment** (see [Security notes](#security--production-notes)).

† Verified via `Webhook-Signature` HMAC or `cf-webhook-auth` secret when configured. Unsigned requests are accepted **only** in demo mode (no Cloudflare env) so the dashboard simulator works locally.

Example — create a fixture:

```bash
curl -X POST http://localhost:3000/api/matches/create \
  -H 'Content-Type: application/json' \
  -d '{"homeTeam":"Arsenal","awayTeam":"Chelsea","competition":"Premier League",
       "kickoffTime":"2030-01-01T20:00:00Z","autoRecord":true}'
```

Example — simulate what Cloudflare sends when OBS starts:

```bash
curl -X POST http://localhost:3000/api/webhooks/cloudflare \
  -H 'Content-Type: application/json' \
  -d '{"event_type":"live_input.connected","input_id":"<liveInputId-from-dashboard>"}'
```

Example — ingest telemetry (what the dashboard polls every 10s) and overlay toggle:

```bash
curl http://localhost:3000/api/matches/<matchId>/status
# → { "telemetry": { "connectionState": "CONNECTED", "resolutionLabel": "1920×1080 · 1080p",
#     "framerate": 60, "bitrateKbps": 7400, "bitrateHealth": "EXCELLENT", "source": "demo", … } }

curl -X PATCH http://localhost:3000/api/matches/<matchId>/overlay \
  -H 'Content-Type: application/json' -d '{"showWebScoreboard":false}'
```

---

## Environment variables

See [`.env.example`](.env.example) for the annotated template.

| Variable | Required for | Notes |
|---|---|---|
| `DATABASE_URL` | always | `file:./dev.db` locally (= `<app>/prisma/dev.db`); or `libsql://…` for Turso |
| `DATABASE_AUTH_TOKEN` | remote LibSQL only | Turso auth token |
| `CLOUDFLARE_ACCOUNT_ID` | real streaming | Without it (or the token) → demo mode |
| `CLOUDFLARE_API_TOKEN` | real streaming | Stream · Edit permission |
| `CLOUDFLARE_WEBHOOK_SECRET` | signed video webhooks | Secret returned when registering the Stream webhook |
| `CLOUDFLARE_NOTIFICATIONS_SECRET` | live_input.* events | Notifications destination secret (falls back to the webhook secret) |
| `ADMIN_API_TOKEN` | optional | Gates mutating APIs when set |

## Demo mode vs live mode

| | Demo mode (default) | Live mode (env set) |
|---|---|---|
| Live input creation | Placeholder `demo_…` credentials stored locally | Real `POST /stream/live_inputs` call |
| Player | Slate ("Waiting for the OBS broadcast" / demo explanation) | Cloudflare iframe embed (`iframe.videodelivery.net/<playbackId>`) |
| OBS streaming | Not possible (keys are placeholders) | Paste credentials into OBS |
| Webhooks | Unsigned simulator events accepted (dashboard buttons) | HMAC/shared-secret verified; unsigned rejected |
| UI badges | "DEMO MODE" banners in header/dashboard | "Cloudflare connected" |

## Database

`prisma/schema.prisma` models `Match` (teams, competition, venue, kick-off, status, period, goals, `autoRecord`, `showWebScoreboard` overlay flag, `liveInputId`, `rtmpsUrl`, `streamKey`, playback URLs, `replayVideoId`, thumbnail), `ChatMessage`, and a `WebhookEvent` audit log. `status`/`period` are validated strings (SQLite has no native enums in Prisma; the allowed values live in `src/lib/matches.ts`).

The client uses `engineType = "client"` (WASM query engine) with the **LibSQL driver adapter** (`src/lib/prisma.ts`): no native engine binaries to download at runtime, works in serverless/restricted environments, and a Turso/LibSQL database is a `DATABASE_URL` change away. To use PostgreSQL instead: change the datasource provider, set a Postgres `DATABASE_URL`, run migrations, and swap the adapter — the schema/models carry over. Prefer the classic native engine? Remove `engineType = "client"` and the adapter wiring, then `prisma generate` as usual.

Day-to-day:

```bash
npm run db:seed      # ensure tables + demo data (zero-config path)
npm run db:push      # sync schema to DB via Prisma CLI (needs internet for CLI engines on first run)
npm run db:migrate   # create + apply migrations in development
npm run db:studio    # Prisma Studio
```

## Deploying to Cloudflare Workers (OpenNext)

The repo ships a ready-to-deploy Workers setup: `wrangler.jsonc` + `open-next.config.ts` (worker **`sportstream-live`**, R2 incremental-cache bucket `sportstream-live-opennext-cache`, `nodejs_compat` enabled), plus `npm run preview` / `npm run deploy` scripts.

> **Why the names must match:** the self-reference service binding (`WORKER_SELF_REFERENCE`) has to point at the Worker itself. An earlier auto-generated setup named the Worker `sport` (from the repo name) but bound the self-reference to `sportstream-live`, so the first deploy failed with error **10143** ("references Worker which was not found"). The committed config keeps both as `sportstream-live`, so Wrangler creates the Worker and its binding in a single deploy.

### 1. Create the production database (Turso/LibSQL)

Workers have **no local filesystem**, so the deployed app cannot use `file:./dev.db` — `DATABASE_URL` must be a remote LibSQL URL:

1. Create a database at [turso.tech](https://turso.tech) (e.g. `sportstream-live`), copy its `libsql://…` URL, and create an **auth token**.
2. From your machine, create the tables + demo data in that remote DB:
   ```bash
   DATABASE_URL="libsql://<db>-<org>.turso.io" DATABASE_AUTH_TOKEN="<turso-token>" npm run db:seed
   ```

### 2. Set Worker variables & secrets

Dashboard → your Worker (or Workers & Pages → `sportstream-live`) → **Settings → Variables and Secrets**:

| Type | Key | Value |
|---|---|---|
| Variable | `CLOUDFLARE_ACCOUNT_ID` | your account id |
| Variable | `DATABASE_URL` | `libsql://…` (Turso) |
| Secret | `CLOUDFLARE_API_TOKEN` | Stream Edit token |
| Secret | `DATABASE_AUTH_TOKEN` | Turso token |
| Secret | `CLOUDFLARE_WEBHOOK_SECRET` | set in Stage 2 webhook registration |
| Secret (optional) | `ADMIN_API_TOKEN` | gates dashboard APIs |

`.dev.vars` (see `.dev.vars.example`) is for **local** `npm run preview` only — Wrangler never uploads it on deploy.

### 3. Build & deploy commands (Workers Builds / Git integration)

- **Build command:** `npm run build` (the script runs `next build && opennextjs-cloudflare build`, and `open-next.config.ts` sets OpenNext's internal `buildCommand` to plain `next build` so the bundling step doesn't recurse)
- **Deploy command:** `npx wrangler deploy` (Wrangler detects the OpenNext project and forwards to its deploy, which uploads the `.open-next` bundle + populates the R2 cache)

> Either pair of commands works — `npx opennextjs-cloudflare build` / `npx opennextjs-cloudflare deploy` is equivalent. What does **not** work is a build step that only runs plain `next build`: the deploy then fails with *"Could not find compiled Open Next config"* because `.open-next/worker.js` was never produced. That is why the combined `build` script exists.

Committing/pushing to `main` then deploys automatically; or run `npm run deploy` locally after `wrangler login`. First deploy creates the Worker + R2 cache bucket.

### 4. Verify

Visit `https://sportstream-live.<your-subdomain>.workers.dev/api/health` — expect `"database":"up"` and `"cloudflare":"configured"`, and the homepage should list the seeded matches. For Stage 2 webhooks, this deployed origin gives you a public URL directly — no tunnel needed: `https://sportstream-live.<your-subdomain>.workers.dev/api/webhooks/cloudflare`.

---

## Testing & verification

```bash
npm test             # vitest: webhook signature verification, event normalisation,
                     # Cloudflare request/response builders, public serialisation (no key leaks)
npm run typecheck
npm run build
```

## Project structure

```
src/
  app/
    page.tsx                    Match Centre (/)
    dashboard/page.tsx          Broadcaster Dashboard (/dashboard, client)
    match/[matchId]/page.tsx    Watch page (server shell + initial chat)
    api/
      matches/route.ts          GET list (public) · POST alias
      matches/create/route.ts   POST create fixture + live input
      matches/[id]/route.ts     GET · PATCH · DELETE
      matches/[id]/score/route.ts
      matches/[id]/status/route.ts        Ingest telemetry proxy (Cloudflare live-input status)
      matches/[id]/overlay/route.ts       Show/hide web scoreboard toggle
      matches/[id]/regenerate-key/route.ts
      matches/[id]/chat/route.ts
      admin/matches/route.ts    Dashboard list incl. credentials
      webhooks/cloudflare/route.ts
      health/route.ts
  components/                   MatchCard, MatchWatchClient, StreamPlayer, Scoreboard,
                                FanChat, ObsConnectionPanel, IngestTelemetry, StatusBadge
  lib/
    prisma.ts                   Prisma client + LibSQL adapter + URL resolution
    cloudflare.ts               Live Inputs client (real API + demo fallback)
    webhook.ts                  Signature verification + payload normalisation
    match-service.ts            Create/rotate/delete + webhook event application
    matches.ts                  Domain constants, zod schemas, public serialisation
    auth.ts                     Optional ADMIN_API_TOKEN gate
prisma/
  schema.prisma
  seed.ts                       Demo data (creates tables if missing, then seeds)
scripts/prisma-generate.mjs     postinstall generate wrapper (client-engine friendly)
tests/                          webhook.test.ts · cloudflare.test.ts · telemetry.test.ts
```

## Security & production notes

- **Stream keys are secrets.** Public endpoints strip `streamKey`/`rtmpsUrl` (`serializeMatch`); credentials are returned only by create/regenerate/admin-list responses (caller's own key, over TLS). Rotate via **Regenerate Key** if one leaks — rotation deletes the old live input, killing the old key immediately.
- **Protect the dashboard before going public.** `ADMIN_API_TOKEN` is a stop-gap gate; put proper user auth (NextAuth/Clerk/etc.) in front of `/dashboard` and the mutating APIs.
- **Webhooks:** signature-verified with a timestamp window; keep `CLOUDFLARE_WEBHOOK_SECRET` set whenever Cloudflare is configured. Every event lands in `WebhookEvent` for audit/debugging.
- **Signed playback URLs** (optional hardening): set `requireSignedURLs: true` in `buildCreateLiveInputBody` and mint short-lived Stream JWTs per viewer — deliberately left off so the MVP embed works out of the box.
- **Chat** is unauthenticated polling (3 s) with length limits — add rate limiting/moderation/profanity filtering for public matches.
- **Telemetry honesty:** Cloudflare's `GET live_input` exposes a connection-state string (`connected`, `reconnecting`, `client_disconnect`, …) but does not document framerate/bitrate fields; resolution comes from the active live video's `input.width/height`. Our status endpoint surfaces fps/bitrate whenever Cloudflare returns them and otherwise shows "—" (OBS stats stay authoritative for encoder bitrate). Demo-mode telemetry is synthesised and labelled DEMO.
- **Realtime:** the watch page polls match state every 4 s and chat every 3 s — simple and robust at MVP scale. Upgrade path: SSE or WebSockets for score/status push, and Cloudflare stream-viewer counts if you want an "X watching" badge.
- **Scaling:** swap SQLite → Postgres/Turso via `DATABASE_URL` (+provider/adapter), move long-lived polling to single-instance or push-based updates, and remember Cloudflare can't webhooks to private hosts — the endpoint must be publicly reachable in production.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Player shows "Waiting for the OBS broadcast" forever | Demo mode (no Cloudflare env), OBS not streaming to that key, or OBS still connecting — check the match `liveInputId` matches the key in OBS; try Regenerate Key |
| Match never flips to LIVE | Webhook not registered/reachable: check the public URL, tunnel, and the `WebhookEvent` audit rows; `live_input.connected` may arrive via Notifications (dialect B) — both are handled |
| Match stuck in PROCESSING | No "recording ready" event yet (encoding takes a while) or the Stream webhook (dialect A) isn't registered — check `WebhookEvent`; the recording uid may already be attached |
| `401 Invalid webhook signature` | Raw body was altered before verification (never re-serialise JSON before verifying), wrong secret, or a stale timestamp (>5 min clock skew) |
| `CLOUDFLARE_WEBHOOK_SECRET is not configured` (500) | Cloudflare configured but no secret set — set it (Step 2A) rather than accepting unsigned events |
| Telemetry shows "—" for fps/bitrate (real mode) | Cloudflare doesn't expose those fields on every live-input payload — resolution + signal state still come from the API; check OBS's own stats for encoder bitrate/FPS |
| Web scoreboard banner missing on watch page | Intended when **Show Web Scoreboard** is OFF in the dashboard (rig graphic burned into the feed) — toggle it back on to restore the web banner |
| LL-HLS buffering/jitter | B-frames enabled in OBS, or keyframe interval ≠ 2 s — see the OBS settings table |
| Deploy: "Could not find compiled Open Next config" | Build step ran only `next build` without OpenNext bundling — use `npm run build` (combined script) or `npx opennextjs-cloudflare build` as the build command |
| Deploy fails with error 10143 (`WORKER_SELF_REFERENCE` … not found) | Worker `name` and self-reference `service` in `wrangler.jsonc` diverged — keep both `sportstream-live` |
| Deployed site errors on database/homepage | `DATABASE_URL` still points at `file:./dev.db` — Workers need the remote `libsql://` Turso URL (+ token secret), seeded per above |
| `prisma generate` fails offline | Use `node scripts/prisma-generate.mjs` (the postinstall wrapper); migration commands still need a normal internet connection on first run |

## References

- [Cloudflare Stream — Start a live stream (Live Inputs API, LL-HLS requirements)](https://developers.cloudflare.com/stream/stream-live/start-stream-live/)
- [Create a live input (API reference)](https://developers.cloudflare.com/api/resources/stream/subresources/live_inputs/methods/create/)
- [Cloudflare Stream webhooks (registration + `Webhook-Signature` verification)](https://developers.cloudflare.com/stream/manage-video-library/using-webhooks/)
- [Testing Stream webhooks locally](https://developers.cloudflare.com/stream/examples/test-webhooks-locally/)
- [Cloudflare Notifications — Stream Live events](https://developers.cloudflare.com/notifications/notification-available)
- [Retrieve a live input — `GET /accounts/{account_id}/stream/live_inputs/{id}` (status enum)](https://developers.cloudflare.com/api/resources/stream/subresources/live_inputs/methods/get/)
