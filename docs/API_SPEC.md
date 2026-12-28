# API_SPEC.md

Base: `/api/v1`. JSON. Authenticated requests use `Authorization: Bearer <supabase_token>`. Errors:

```json
{ "error": { "code": "auth_invalid_token", "message": "Your session is not valid. Sign in again.", "fields": {} } }
```

`message` is always plain language, safe to show. FastAPI generates the OpenAPI schema; this file lists the intended surface. If code and this file differ, fix the file in the same PR.

The generated OpenAPI document defines an HTTP bearer security scheme with `bearerFormat: JWT` and applies it to protected operations. Health endpoints and the guest assistant are public.

Health endpoints are outside `/api/v1`: `GET /health/live` returns `200 {status: ok}` when the process runs. `GET /health/ready` checks database connectivity and the user/profile schema without fetching farmer data. It returns `200 {status: ready}` or `503 account_store_unavailable`; its deadline is `READINESS_TIMEOUT_SECONDS` (default 5). Database connections have a separate `DATABASE_CONNECT_TIMEOUT_SECONDS` deadline (default 10).

The web account bootstrap allows `NEXT_PUBLIC_ACCOUNT_TIMEOUT_SECONDS` (default 90, range 15–180) for an idle API to wake. It returns the private user summary and the owner's profile when one exists, so startup needs one authenticated API request instead of separate bootstrap and profile requests. Ordinary writes retain their 15-second deadline. Startup timeouts and service/database failures have separate feedback from offline failures; retry keeps the SDK session and uses the idempotent bootstrap route.

## Authentication and security
Supabase Auth handles name/email/password registration, email/password sign-in, password recovery, session persistence, refresh and authentication rate limits. Pilot registration temporarily skips email confirmation and returns the farmer to sign-in; Supabase Confirm email must be off. Passwords are sent only to Supabase; the FastAPI contract is unchanged. The Think Bee API does not send OTPs, set auth cookies, issue JWTs, refresh sessions or expose logout endpoints. The SDK's existing PKCE callback remains available for recovery and older verification links.

Every protected FastAPI route uses one shared auth dependency. It reads the bearer token, validates its signature against the Supabase project JWKS, and checks `iss`, `aud`, `exp` and `sub`. The dependency maps `sub` to `users.supabase_user_id`, rejects missing, invalid or expired tokens with `401`, and rejects suspended or deleted local users with `403`. JWKS may be cached with a short TTL, but a signing-key miss triggers one refresh before rejection.

The verifier accepts only configured asymmetric signing algorithms and the Supabase `authenticated` role; it never verifies browser tokens with the service-role secret. Authentication errors use `auth_required`, `auth_invalid_token` or `auth_token_expired` and include `WWW-Authenticate: Bearer`. A temporary JWKS/provider failure returns `503 auth_verifier_unavailable` rather than treating a valid user as signed out.

- `POST /auth/bootstrap` (authenticated, idempotent) -> maps the Supabase user to a local user, creates the unique farmer ID on first use, returns `{user, profile, is_new}`
- `DELETE /me` -> starts account deletion

Implemented foundation routes:
- `POST /auth/bootstrap` returns `200 {user, profile, is_new}`. `profile` is the authenticated owner's private profile or `null` until profile setup is complete. It takes no request body. First use creates a UUIDv7 account and a `TB-` plus eight-character Crockford base32 farmer ID; retries and concurrent requests return the same account. Only the request that creates it returns `is_new: true`. Clients cannot set account IDs, roles or status.
- `GET /me` validates the Supabase token and the current local account status, then returns the same `user` shape. An unmapped Supabase user receives `409 auth_bootstrap_required` and must call bootstrap first.
- The private account response contains `id`, `farmer_id`, `status`, `is_think_bee_admin`, `locale`, `last_seen_at`, `created_at` and `updated_at`. It contains no email, Supabase subject, token or session credentials. `last_seen_at` is initialized at account creation; tracking later activity is not implemented yet.
- Both routes reject suspended/deleted accounts with `403 account_suspended` / `account_deleted`. They return `503 account_store_unavailable` for a temporary database failure; bootstrap may return `503 farmer_id_unavailable` after exhausting the configured collision retries. Retrying bootstrap after a lost response is safe.

Application routes use `require_current_user`. Bootstrap and account deletion use the lower-level `require_authenticated_identity`: bootstrap creates a first-time mapping, while deletion accepts retries for deleted accounts and lets suspended users remove their data. All writes lock the current account row until commit so a concurrent deletion cannot be followed by a new farm or profile write. The account summary is not a public chat profile.

## Me and profiles
- `GET /me`, `PATCH /me`
- `GET /me/chat-profile`, `PATCH /me/chat-profile`
- `GET /community-profiles/{member_id}` (public fields with privacy controls applied)
- `GET /users/{farmer_id}` (public chat profile only)
- `GET /users/search?q=` (farmer ID)
- `POST /blocks/{user_id}`, `DELETE /blocks/{user_id}`, `GET /blocks`

Implemented owner profile operations:
- `PATCH /me` accepts `{locale}` from `SUPPORTED_LOCALES` (default `en-NG`) and returns the private account summary. Identity, status and admin fields are not editable.
- `GET /me/chat-profile` returns `404 profile_not_found` until the owner creates it.
- `PATCH /me/chat-profile` creates or updates the owner's profile. Creation requires a full name, a globally unique nickname, country code, experience level and hive count. Nicknames accept 3–30 ASCII letters, numbers, dots, underscores or hyphens; uniqueness is case-insensitive. Country codes use ISO 3166-1 alpha-2. Hive counts range from zero to one million.
- The owner can edit their bio, state/region, organisation and visibility for experience, hive count and organisation. Country and nickname appear in community messages. Experience visibility defaults on; hive count and organisation default off. `community_welcome_seen` controls the one-time post-setup community welcome screen.
- `GET /community-profiles/{member_id}` returns only nickname, profile photo, country code and optional experience, hive count and organisation after applying the owner's visibility choices. Full name, email, exact farm coordinates and other private registration data never appear in this response or message metadata.
- Profile responses contain private full name and owner-editable fields for the authenticated owner, plus `created_at` and `updated_at`. Avatar assignment awaits the validated upload pipeline, so clients cannot submit `photo_key` yet.
- All input objects reject unknown fields. Empty patches and invalid values return `422` using the shared error envelope, without echoing submitted values.

Account deletion:
- `DELETE /me` takes no body and returns `202 {status: pending|completed, requested_at, completed_at}`. It always targets the bearer token's account; clients cannot supply another user's ID.
- The first request atomically marks the local account deleted, clears profile/preferences and private farms/units, and saves an `account_deletions` job. The minimal identity tombstone prevents old tokens from recreating the account. Normal application routes immediately reject the old account.
- Retries return the same deletion request. A suspended account can request deletion; an unmapped identity receives `409 auth_bootstrap_required`. A failed local transaction returns a retryable error and leaves the account/data intact.
- The ARQ worker polls durable pending jobs each minute and deletes the Supabase Auth user using the backend credential after local cleanup commits. Timeouts, missing configuration, rejected credentials and provider failures remain pending with capped exponential retry. A Supabase `user_not_found` error is treated as an already-completed deletion; other errors do not imply success.
- The frontend must show confirmation before calling DELETE and clear its local private data and Supabase session after acceptance. The worker continues without the browser or a valid session. Future chat, scan, media and reminder modules must extend local cleanup before they ship.

## Farms
- `GET/POST /farms`, `GET/PATCH/DELETE /farms/{id}`
- `GET/POST /farms/{id}/units`, `PATCH/DELETE /units/{id}`

Implemented farm operations are owner-only, including for admins. Missing and other users' IDs both return `404 farm_not_found` / `unit_not_found` without revealing existence or coordinates.

- `POST /farms` accepts `{client_id: UUID, name, kind: crops|bees|both, state?, lga?, lat?, lng?}`. Name is 1–120 characters; LGA requires a state. A private saved pin must supply both valid coordinates or neither. The submitted pin reflects the farmer's permission; no location is inferred.
- `PATCH /farms/{id}` accepts name, kind and location fields. Omitted fields stay unchanged. Coordinates must be changed or cleared together. Changing farm kind is rejected with `409 farm_kind_conflict` if existing units are incompatible.
- `POST /farms/{id}/units` accepts `{client_id: UUID, name, kind: hive|crop_block, details?}`. A hive belongs to `bees` or `both`; a crop block belongs to `crops` or `both`. `details` accepts `hive_type` for hives, or `crop` and positive `area_hectares` for crop blocks. Unknown or incompatible details are rejected.
- `PATCH /units/{id}` accepts name and details; an included details object replaces the prior details (`{}` clears it). Unit kind, farm, owner and client ID cannot be changed.
- Creates return `201` with the saved object, including its UUIDv7 ID, client ID and timestamps. Units include `farm_id`. Retrying an existing client ID in the same owner/farm scope returns the stored object without applying the retry's fields. Concurrent creation is serialized with account deletion and capacity checks. Caps default to 20 farms per user and 200 units per farm; retries still succeed at the cap.
- `GET /farms` and `GET /farms/{id}/units` accept `cursor` (UUID) and `limit`. Responses are `{items, next_cursor}` ordered by ID; the final page has a null cursor. Default page size is 50, maximum 100, configurable. `GET /farms/{id}` returns the farm, with exact coordinates only to its owner.
- Deletes return `204`; deleting a farm cascades to its units. A retry for an absent item returns `404`, which a deletion outbox can treat as already removed. Creation retries are deduplicated while the resource exists; clients must process a resource's writes in order and discard pending creates after a confirmed deletion.

## Guest Ask ThinkBee for Macaney

Send `POST /api/v1/assistant/guest/ask` to the ThinkBee API host over HTTPS. The Macaney page can call this route directly with `Content-Type: application/json`.

```json
{"text": "How should I store harvested honey?"}
```

Send only `text`, which must contain 1 to 1,000 characters after trimming. Each submission is a standalone question. The API uses the same Gemini answer validation and safety checks as the signed-in assistant. It sends the question to Gemini and stores no guest thread, question, photo or answer in ThinkBee. Quota counters contain no question text.

| Status | What the Macaney page should do |
| --- | --- |
| `200` | Render the `AnswerResult` fields `answer`, `confidence`, `warnings`, `next_steps`, and any `follow_up_questions`. The `status` field distinguishes an answer, clarification, and refusal. Render these as text. |
| `422` | Keep the question in the composer and show `error.message`. |
| `429` | Show `error.message`, disable resubmission for the seconds in `Retry-After` (also `error.fields.retry_after_seconds`), and offer a link to the ThinkBee app at `/ask` on the app domain. |
| `404`, `503` | The guest feature is disabled or temporarily unavailable. Show `error.message` and keep the typed question available. |

Only this guest endpoint is required for the Macaney chat box. The browser sends no cookies or bearer token. The app link opens the signed-in assistant for photos, farm context, and saved conversations.

### Deployment

- Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` on the ThinkBee API service to run guest quota checks against Upstash over HTTPS. Both are required together. With both unset, the guest quota uses `REDIS_URL`. The ARQ worker uses a native Redis connection through `REDIS_URL`, including when the guest quota uses Upstash REST. Generate a backend-only `GUEST_ASSISTANT_IP_HASH_SECRET` with `openssl rand -hex 32` and use the same value on all API instances. Enable the route with `GUEST_ASSISTANT_ENABLED=true`.
- Append `https://macaney.com` to `ALLOWED_ORIGINS`, preserving the existing app origin. Add other Macaney origins only if they serve the page. The API exposes `Retry-After` to allowed browsers.
- Verify Uvicorn reports each visitor's IP through the hosting platform's trusted proxy configuration. Keep forwarded headers restricted to known proxy addresses or networks and check from two separate networks before enabling traffic. [Uvicorn settings](https://uvicorn.dev/settings/#http)
- Defaults are five accepted requests per IP (IPv6 /64) per one-hour window and 100 across the site per 24-hour window. Each window starts on its first accepted request. Set `GUEST_ASSISTANT_HOURLY_LIMIT` and `GUEST_ASSISTANT_DAILY_LIMIT` to tune them. Provider failures consume an accepted attempt. The guest route allows up to eight seconds for the Redis quota check, including connection setup. Set `GUEST_ASSISTANT_REDIS_TIMEOUT_SECONDS` to tune the deadline. If the check fails, the route returns `503` before contacting Gemini. API logs beginning with `Guest quota unavailable` identify the failing step without recording credentials, client IPs, or question text.

## Scans and assistant
- `POST /uploads/presign` {purpose: scan|chat_image|chat_audio|avatar, content_type, bytes} -> {upload_url, key}
- `POST /scans/photos` accepts one authenticated binary photo and returns a private, owner-scoped key. The API validates and normalizes the photo before storage.
- `POST /scans` {subject, subject_type?, farm_id?, unit_id?, image_keys[], note?, client_id} -> 202 {id, status}. Retry using the same client ID.
- `GET /scans/{id}` -> stored result when done. `GET /scans?cursor={id}&limit=25` returns the owner’s scans, newest first by `(created_at,id)`; use the last item ID as the next cursor. Failed scans remain visible and opening one never reruns AI.
- `POST /scans/{id}/conversation` opens or creates the single private thread for a completed scan (`ThreadResponse`). Ownership is checked; incomplete/failed scans return 409.
- `POST /scans/{id}/chat` {text, image_keys?, client_id?, thread_id?} preserves the AnswerResult response and uses that scan’s thread; an unrelated thread ID is rejected.
- `POST /assistant/threads` {farm_id?, unit_id?, client_id?} -> 201 ThreadResponse. With a client ID, the thread uses that UUID as its ID and retries return the same thread. Selected farm/unit must belong to the caller.
- `GET /assistant/threads?cursor={id}&limit=25` -> owned threads, newest activity first, including `title`, nullable `scan_id`, and timestamps. Maximum page size is 50. `GET /assistant/threads/{id}` opens owned thread metadata.
- `GET /assistant/threads/{id}/messages?before={messageId}&limit=50` returns the latest page in chronological order; `before` loads an earlier page. Each message includes `client_id`, `state` (sent/failed), and nullable `result` containing the complete AnswerResult including safety fields. Legacy messages retain available safety metadata.
- `POST /assistant/threads/{id}/messages` {text, image_keys?, client_id?} -> AnswerResult JSON. Send the same client ID on retry: generation and message storage are deduplicated. Reusing an ID with different text/photos returns 409. Invalid/foreign photo references return 422. Provider failure returns 503 `ai_unavailable`, persists a failed user question and leaves it retryable. Successful replies retain structured confidence, next steps and warnings. The `/stream` variant emits a complete validated answer through SSE and also persists it.
- Context contains the linked original scan and bounded recent sent messages plus the selected owned farm/unit name and kind. Exact saved farm coordinates are excluded. General conversations use Vertex AI, as scan follow-ups do.
- `POST /assistant/messages/{id}/feedback?value=up|down` checks ownership and saves feedback.

## Confirmed field logs

- `GET /records/timeline?cursor={scan|log}:{id}&limit=25` -> TimelinePage `{items,next_cursor}`. Entries contain their original ScanDetail or RecordResponse, typed by `kind`. One owner-filtered feed sorts both scans and logs by date, kind and ID descending, with cursor pagination across the combined feed. It does not page the two sources separately.

- `GET /records?cursor={id}&limit=25` -> owned confirmed logs ordered by `(occurred_at,id)` descending, maximum 50 per page. `GET /records/{id}` returns one owned log.
- `POST /records` {client_id, title, note, type, occurred_at, farm_id?, unit_id?, scan_id?, confirmed:true} -> 201 RecordResponse. Type is observation, inspection, treatment, planting, harvest or note. Date must include a timezone. Confirmation is mandatory; draft editing happens locally. A source scan must be completed and owned. The server derives source (scan/manual) and status (saved); AI cannot set work done.
- `PUT /records/{id}` confirms replacement editable fields with the same input shape; `DELETE /records/{id}` returns 204. Original scan advice remains immutable and linked. Foreign log IDs return 404.
- Create retries use `(user_id,client_id)` and return the stored log. Field logs, scan threads and messages are purged through account deletion. Browser snapshots/drafts/outbox are account-scoped and cleared on sign-out.


Scan result shape:
```json
{
  "task": "scan_analysis",
  "status": "completed|needs_clarification|refused|unavailable",
  "likely_causes": [{"name": "string", "confidence": "low|medium|high", "reasoning": "string"}],
  "overall_confidence": "low|medium|high",
  "observations": ["string"],
  "weather_relevance": "string|null",
  "needs_better_photo": false,
  "better_photo_hint": null,
  "follow_up_questions": ["string"],
  "next_steps": ["string"],
  "protective_gear_warning": "string|null",
  "pollinator_warning": "string|null",
  "label_notice": "string",
  "expert_referral": "string|null",
  "suggested_record": {"title": "string", "type": "string"},
  "refusal": null,
  "disclaimer_version": "1"
}
```

The authoritative AI output schemas, refusal objects and examples are in `docs/AI_PROMPTS.md`.

## Weather and daily briefings

Both routes are authenticated. The server verifies that the selected farm belongs to the caller. Exact device coordinates are accepted only in the redacted `X-ThinkBee-Latitude` and `X-ThinkBee-Longitude` request headers; they must never appear in access logs, analytics, response bodies or AI context. If those headers are absent, the server uses the selected farm's saved pin, then its State/LGA.

- `GET /weather/current?farm_id={uuid}` -> current localized weather plus the next 24–48 hours from the cache/provider layer.
- `GET /briefings/daily?farm_id={uuid}&date={YYYY-MM-DD}` -> the saved or generated briefing for the farm's local date. `date` defaults to today and cannot request an unbounded historical range.

Full paths are `GET /api/v1/weather/current` and `GET /api/v1/briefings/daily`.

Weather response:

```json
{
  "status": "live|cached|stale|unavailable",
  "location": {"source": "device_gps|saved_pin|state_lga|none", "label": "Ibadan North, Oyo", "precision": "two_decimals|administrative_area|none"},
  "observed_at": "2026-11-06T08:00:00+01:00",
  "expires_at": "2026-11-06T09:30:00+01:00",
  "temperature_c": 28.4,
  "humidity_percent": 84,
  "rain_probability_next_4h_percent": 70,
  "rain_probability_next_24h_percent": 85,
  "wind_speed_kmh": 13,
  "wind_direction": "SW",
  "forecast_hours": [{"at": "2026-11-06T09:00:00+01:00", "temperature_c": 29.1, "humidity_percent": 82, "rain_probability_percent": 65, "wind_speed_kmh": 14, "wind_direction": "SW"}],
  "limitations": []
}
```

Unavailable numeric fields are `null`; they are never guessed. A stale response includes the original observation time and a plain-language limitation. Cache freshness and provider rules are defined in `docs/AI_WEATHER_INTEGRATION.md`.

Daily briefing response:

```json
{
  "task": "daily_briefing",
  "status": "ready|limited|unavailable",
  "local_date": "2026-11-06",
  "location_label": "Ibadan North, Oyo",
  "weather_summary": "Warm and humid, with rain likely this afternoon.",
  "priorities": [{"title": "Check field drainage", "reason": "Rain may be heavy.", "timing": "Before rain", "source_task_id": null}],
  "pest_risks": [{"name": "Conditions may favour fungal growth", "level": "medium", "reason": "Humidity and temperature cross the threshold on consecutive forecast days.", "action": "Inspect leaves for visible signs."}],
  "hive_advice": "Wait for a dry, calm period before opening the hives.",
  "postponed_tasks": [],
  "alerts": [],
  "limitations": [],
  "refusal": null,
  "generated_at": "2026-11-06T06:00:00+01:00",
  "prompt_version": "daily_briefing:1",
  "weather_observed_at": "2026-11-06T05:45:00+01:00"
}
```

The domain portion follows `DailyBriefingOutput` in `docs/AI_PROMPTS.md`; API metadata is added by the server. `limited` is returned when weather is missing or stale but non-weather priorities can still be shown. `unavailable` is returned when no useful briefing can be produced. Generating a briefing does not mark any reminder or record as done.

## Records, reminders, sync
- `GET/POST /records`, `PATCH/DELETE /records/{id}`, `POST /records/from-scan/{scan_id}` (farmer confirms)
- `GET/POST /reminders`, `PATCH/DELETE /reminders/{id}`, `POST /reminders/{id}/done|postpone|dismiss`
- `POST /sync/push` {changes: [{table, op, client_id, data, updated_at}]} -> per item result
- `GET /sync/pull?since=` -> changes

## Chat
- `GET /chats` -> spaces the user is in with last message and unread
- `POST /chats/direct` {user_id | farmer_id}
- `POST /spaces` (Think Bee admin only) {kind, name, description, visibility, parent_space_id?}
- `GET/PATCH /spaces/{id}`, `POST /spaces/{id}/join` {invite_code?}, `POST /spaces/{id}/leave`
- `GET /spaces/{id}/members`, `PATCH /spaces/{id}/members/{user_id}` {role} (space admin or Think Bee admin), `DELETE /spaces/{id}/members/{user_id}`
- `POST /spaces/{id}/members/{user_id}/mute` {minutes}
- `POST /spaces/{id}/rooms` (space admin) topic room
- `GET /spaces/{id}/messages?before_seq=&after_seq=&limit=`
- `POST /spaces/{id}/messages` {client_msg_id, kind, body?, media_keys?, reply_to_id?, scan_id?} -> idempotent
- `DELETE /messages/{id}`
- `POST /spaces/{id}/pins` {message_id}, `DELETE /spaces/{id}/pins/{message_id}`
- `POST /spaces/{id}/read` {seq}
- `PATCH /spaces/{id}/me` {muted: bool, rules_accepted: bool}
- `POST /reports` {target_type, target_id, reason, note?}

## Push
- `POST /push/subscribe`, `DELETE /push/subscribe`

## Admin (Think Bee admin)
- `GET /admin/reports`, `POST /admin/reports/{id}/action`
- `POST /admin/users/{id}/suspend`, `POST /admin/spaces/{id}/close`
- `GET /admin/audit`

## WebSocket `/ws`
The browser sends an `auth` event containing the current Supabase access token immediately after opening the socket. The server validates it with the same JWT verifier before subscribing the connection to any user or space channels. No other client event is accepted before authentication.

Server events: `message.new`, `message.deleted`, `message.receipt`, `typing`, `presence`, `member.joined`, `member.removed`, `role.changed` (also stored as a system message), `space.updated`, `pin.changed`, `scan.ready`.
Client events: `auth` {access_token}, `typing.start|stop`, `read` {space_id, seq}, `resume` {spaces: [{id, last_seq}]}, `ping`.
Every event carries `id` and `space_id` where relevant. Messages are never created through the socket; always through REST, so idempotency and permission checks have one path.

## Limits (all configurable)
`MAX_VOICE_SECONDS`, `MAX_IMAGES_PER_MESSAGE`, `MAX_IMAGE_BYTES`, `MAX_GROUP_MEMBERS`, `MAX_COMMUNITY_MEMBERS`, `SCANS_PER_DAY`, `QUESTIONS_PER_DAY`.
