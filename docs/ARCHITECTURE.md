# ARCHITECTURE.md

## Overview

```
Browser (PWA: Next.js, Serwist SW, Dexie)
   |  Supabase Auth (email/password; confirmation deferred for pilot)
   |  HTTPS REST + SSE with Bearer JWT     |  WebSocket auth event (chat)
   v                                       v
FastAPI (api/)  ---- Redis (pub/sub, app rate limits, presence, weather cache)
   |    |
   |    +---- Providers: Gemini (AI), Open-Meteo (weather), Web Push, S3 storage
   v
PostgreSQL
```

## Frontend structure

- App Router with route groups: `(onboarding)`, `(main)` (tabs), `(admin)` (desktop console).
- Server components for static shells and data that does not need the browser. Client components for chat, scan, recorder, outbox.
- **Local-first layer** in `lib/db`: Dexie tables `drafts`, `records`, `reminders`, `chats`, `messages`, `outbox`, `media_queue`, `sync_state`. UI reads from Dexie through live queries and TanStack Query hydrates it from the server. Writes go to Dexie first.
- **Outbox worker** in `lib/outbox`: processes queued items in order per chat, with backoff, triggered on reconnect, app open, and visibility change (iOS has no background sync).
- **Realtime** in `lib/realtime`: one WebSocket per session with heartbeat and resume from last seen event id. Falls back to polling every 15 seconds when sockets fail.
- **Generated API client** from OpenAPI. Errors map to a single `AppError` type with a plain-language message.
- **Authentication** through `@supabase/supabase-js`. Supabase owns email/password sign-in, email verification, password recovery, token persistence, refresh and auth rate limits. The API client reads the current session and attaches the access token as a bearer header without copying it into application state or custom storage.
- **Service worker** (Serwist): precache app shell, runtime cache for images (stale while revalidate), network first for API reads with offline fallback, no caching of authenticated chat media URLs beyond their signed lifetime. Handles Web Push display and click routing.

## Backend structure

Modular monolith. Modules own their tables and expose services. Cross-module calls go through services, never through another module's models.

- `auth`: Supabase JWT verification, local user mapping, session validation
- `users`: accounts, farmer ID, chat profile, privacy settings, blocks
- `farms`: farms and units (hives, crop blocks)
- `scans`: image intake, calls `AIProvider`, stores structured result
- `assistant`: threads and messages with the AI, streaming
- `weather`: private location resolution, normalized current weather and forecasts
- `briefings`: daily advice generation, predictive rules and alert delivery state
- `records`: records, drafts, sync
- `reminders`
- `chat`: spaces, memberships, roles, messages, receipts, mutes, pins, gateway
- `uploads`: presign, validation, processing jobs (EXIF strip, resize, thumbnail, audio probe)
- `push`: subscriptions and delivery
- `moderation`: reports, actions, audit log
- `admin`: Think Bee admin endpoints

Background work: `arq` (Redis) workers for media processing, push delivery, daily briefing generation and retention jobs. Scheduled jobs: reminder dispatch, configurable morning briefings and retention clean-up.

## Authentication design

- Pilot registration sends name/email/password through a temporary SDK client using an implicit signup request with no session persistence, refresh or URL detection. Supabase Confirm email is off, and `NEXT_PUBLIC_AUTH_REQUIRE_EMAIL_CONFIRMATION` defaults to false. The temporary client is disposed after signup; its session never reaches the app's persistent auth client. Success returns to password sign-in. The normal client keeps PKCE for recovery and legacy verification callbacks. No social sign-in is presented, and no backend auth endpoint changes are needed.
- FastAPI never accepts a Supabase service-role key from the browser and never issues or refreshes user tokens.
- One dependency verifies bearer tokens with the Supabase JWKS and validates issuer, audience, expiry and subject. It maps the `sub` claim to `users.supabase_user_id`.
- `POST /auth/bootstrap` creates the local user and farmer ID once, and returns the owner's profile in the same response when available to avoid a second startup request.
- Account deletion removes or anonymises local data first, then deletes the Supabase Auth user through a backend-only service-role call.

## Realtime design

- Client connects to `/ws`, immediately sends the current Supabase access token in an `auth` event, and may send no other event until the server validates it. The server then loads memberships and subscribes to Redis channels `space:{id}` and `user:{id}`.
- Messages are persisted first, then published. Each message has a monotonically increasing `seq` per space for ordering and resume.
- Typing and presence are ephemeral (Redis only, short TTL).
- On reconnect the client sends `last_seq` per open space and receives the missed range through REST (`GET /spaces/{id}/messages?after_seq=`).

## AI layer

Gemini runs on Vertex AI through `google-genai` initialized with `vertexai=True`
and Google Cloud Application Default Credentials. Default project is `thinkbee1`,
location `global`, model `gemini-3.8-flash`; environment variables override all
three. Credentials load from the configured `.env` JSON path or standard ADC; the
SDK manages refresh. AI Studio API keys are no longer used. See `api/README.md`.

`providers/ai/base.py` defines `AIProvider` with `analyze_scan`, `answer_question`, `stream_answer` and `generate_daily_briefing`. `gemini.py` implements it. Prompt text lives in `prompts/` and is versioned. Outputs are validated against Pydantic schemas; invalid output is retried once, then replaced by a safe server-owned fallback. A post-check enforces safety fields and deterministic weather rules (see `docs/AI_SAFETY.md`, `docs/AI_PROMPTS.md` and `docs/AI_WEATHER_INTEGRATION.md`). The app keeps working if the provider is down.

Private history is served through owner-filtered scan/assistant/record APIs.
A scan has at most one linked conversation, while general threads may select an
owned farm/unit. Saved answers keep complete structured safety output. Confirmed
field logs are separate from automatic scan/conversation history. A combined
cursor feed pages scans and logs in date order.

The web journal uses account-scoped Dexie snapshots, drafts and an outbox. Loaded
entries can reopen offline; questions/logs are stored locally before sending,
and retries keep the same client ID. React Query refreshes server data while
reactive snapshots keep acknowledged writes visible. Sign-out clears private
journal data, and generation guards prevent in-flight local writes from restoring
cleared drafts. Reminders remain a separate phase.

## Weather and location layer

`providers/weather/base.py` defines `WeatherProvider`; `open_meteo.py` implements it and a mock provider supplies tests/local development. The weather module resolves permitted live GPS, a saved private farm pin or State/LGA in that order. Redis caches normalized current conditions and 24–48 hour forecasts by truncated coordinate cell for a configurable one-to-two-hour TTL. Exact coordinates never enter AI prompts or logs. Deterministic rules decide unsafe hive/spraying windows and fungal-risk indicators before AI wording is generated.

## Environments

Local (Docker Compose), staging, production. Config by environment variables (`env/*.example`). Health endpoints `/health/live` and `/health/ready`. Structured JSON logs with request id. Errors reported to Sentry with PII scrubbing.
