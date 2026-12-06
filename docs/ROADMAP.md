# ROADMAP.md

Tick tasks as they are finished. One task at a time. Frontend (FE) and backend (BE) tasks can run in parallel against `docs/API_SPEC.md`.

## Phase 0: Setup
- [x] Docs: rewrite the main README with the product story, current capabilities, local setup and ILEMONAcodes developer attribution
- [x] Repo, `web/` Next.js app, `api/` FastAPI app, Docker Compose (Postgres, Redis, S3 emulator)
- [x] Tokens, fonts, Tailwind wiring (`design/tokens.css`), motion presets
- [x] CI: lint, type check, tests on both sides
- [x] OpenAPI to TypeScript client generation
- [x] MSW mock server from the OpenAPI schema
- [x] Dependency audit: patch affected packages, lock API dependencies, align local Python 3.12, add CI vulnerability scans and correct Docker/setup configuration

## Phase 1: Foundation
- [x] BE: Supabase Auth setup (Email / Magic Link), token verification middleware
- [x] BE: farmer ID generation, Supabase user mapping and session validation
- [x] BE: users, farms, farm units (hives, crop blocks), account deletion
- [x] FE: app shell, floating nav, desktop rail, theme switch
- [x] FE: onboarding (splash, welcome, name/email/password registration, password sign-in/recovery, profile, add farm; email confirmation deferred during the pilot)
- [x] FE: pilot registration returns to password sign-in with a success message and no email-verification step
- [x] FE: increase mobile spacing between the auth wordmark and rounded form sheet to match the supplied reference
- [x] FE: use the transparent wordmark and photo-led sign-in and registration layouts, and require a verified account before mounting the main app
- [x] FE: PWA manifest, service worker, offline page, install prompt
- [x] FE: prevent reconnect reloads from interrupting offline fallback navigation; recover through cached Home
- [x] FE: app lock (PIN or biometrics where available)
- [x] FE: install Playwright's clock before app startup and check idle expiry separately from persisted-page restoration

App-lock browser test follow-up (2026-11-29): CI failed idle-expiry assertions
before the separate persisted-page check. Install Playwright's clock before
navigation and pause it after unlock so deadline advancement has no real-time
drift. Reset activity with a key press, which does not initiate a page scroll;
keep restored-page locking in its own test with hidden/inert content assertions.
Lifecycle unit cases cover deadline resets from pointer, keyboard and scroll
activity, including locking exactly at expiry. Production lock logic and timeouts
are unchanged. Verify with a fresh production build using CI environment values,
the complete browser matrix, unit tests, lint, types and the Home bundle budget.

## Phase 2: AI core
- [x] BE: persist one private conversation per scan, retain general AI history and structured safety output, add confirmed field logs and a combined dated timeline with retry IDs
- [x] FE: connect Records history/logs and scan conversations, add Ask Think Bee on Home, preserve drafts and loaded history offline, and clear private journal data on sign-out

Approved history work (2026-11-30): migration `20261130_0005` adds records,
nullable unique scan/thread links, message retry IDs/states and structured answer
storage. Older unlinked threads stay readable; their scan links are not inferred.
One owner-filtered timeline pages scans and confirmed logs together. General AI
uses Vertex with bounded saved conversation/scan context and optional owned
farm/unit names; saved coordinates stay outside AI context. The original scan
result remains unchanged. Reminders are a later task.
Backend validation: all 126 PostgreSQL tests pass, including migration reversal,
ownership, retry deduplication, failed-question persistence, combined pagination
and account deletion; lint and strict types for changed Python code pass.
Deployment requires `alembic upgrade head` before the new web client; the Docker
image now includes `alembic.ini` so that command is available. Cloud migration
and hosted generation have not been performed by this change.
Records now loads a combined timeline and an AI conversations tab; Start a scan
opens the subject selector. Field logs require explicit confirmation and retain
links to original scan advice. Home links to general Ask Think Bee, with optional
farm/unit selection; scan follow-ups reopen their linked private conversation.
Account-scoped Dexie holds loaded detail, typed drafts and an outbox. Stable
client IDs deduplicate retries, failed generation waits for Retry, and local
transactions reject writes from a cleared generation. Reactive saved history
keeps queued questions/logs visible until their persisted replacements arrive.
Sign-out confirmation covers unsynced logs/questions and cached history.
Unsent general questions and unconfirmed field logs are listed as local drafts
in Records, so returning to them does not depend on remembering a conversation
URL. Earlier-message paging can reach the start of long conversations.
Verification includes 112 web unit tests, lint/types, the production build and
Home bundle budget, plus browser cases for restored history, offline questions,
failed-answer retry, confirmed log sync and private journal clearing across all
four layout/theme variants. CI provides the final browser matrix results.

- [x] FE: correct scan follow-up proportions with a viewport-sized mobile conversation, contained message scrolling, a shrinking text field and a bounded desktop panel

Follow-up layout adjustment (2026-11-30): remove the page padding plus nested
viewport-height mismatch and prevent the input's intrinsic width from pushing
Send off-screen. Header, suggestion buttons and composer now share consistent
spacing; the desktop panel has a 56rem maximum width. Keep the existing prompts,
send/upload behavior and response handling. Production browser inspection passed
at 320×480, 390×844 and 1440×900 in light/dark mode, plus 200% text sizing,
suggestion selection, attachment-menu opening and draft retention on a failed
send. All 112 unit tests, strict types and the production build pass; lint has
no errors (existing warnings remain), and Home stays within its bundle budget.

- [x] BE: align Vertex defaults/examples with the verified Gemini 3.8 Flash global configuration, document Render's mounted secret path and preserve safe failure diagnostics

Render follow-up (2026-11-29): production logs show photo uploads succeed, then
analysis fails. Defaults now match the locally verified model/location instead
of the pair that returned HTTP 404. Failure logs distinguish credentials,
provider status, invalid output and unsafe output without logging private
provider messages. Render must use `/etc/secrets/vertex-key.json` and replace
any explicit stale model/location variables, then deploy and create a new scan.
Hosted success remains unverified; existing failed scans do not rerun on GET.
Validation: 120 API tests pass with isolated PostgreSQL enabled and no skips;
lint, strict types for changed Python code and the unchanged OpenAPI check pass.

- [x] BE: preserve application loggers when Alembic configures logging so upload failure logs remain available after migrations

CI logging follow-up (2026-11-29): Alembic's default `fileConfig()` disabled the
already-imported scan router logger during database tests. Pass
`disable_existing_loggers=False`; keep the upload failure warning and its privacy
assertions intact. The new regression runs the actual Alembic environment in SQL
generation mode, without a database connection, and fails before this change.
Validation: all 119 tests pass with isolated PostgreSQL integration tests enabled
and no skips; lint and strict types for changed Python code pass. Tests ran in
the existing local Python 3.11 environment; CI provides Python 3.12.

- [x] BE: fix scan photo upload/read/account cleanup by explicitly closing boto3 clients; cover the upload route and storage failure paths

Photo upload follow-up (2026-11-29): reproduced `/scans/photos` returning 503
because boto3 S3 clients do not implement the context-manager protocol. Use
`contextlib.closing` for upload/read/deletion and log only the exception class on
upload failures. Seven regression cases failed before the fix and pass afterward.
Live verification through the local upload route with real configured private
storage and Vertex AI passed: HTTP 201, stored photo read, validated `completed`
scan result, and direct deletion of the temporary test photo. Authentication was
overridden only inside that local probe with an ephemeral test UUID; no farmer
account or database record was changed. Deploy the API fix to Render before
retesting the hosted browser flow. Lint and strict types for changed code pass;
71 tests pass and 47 database tests skip in the current local environment.

- [x] BE: adapt structured output literals through the GenAI SDK so Vertex enforces the scan task enum
- [x] BE: configure a supported Vertex model/region override after the `thinkbee1` smoke test returned HTTP 404 for Gemini 3.6 Flash in `us-central1`; verify live text and crop-photo output on Gemini 3.8 Flash in `global`
- [x] BE: migrate Gemini requests to Vertex AI project `thinkbee1`, ADC/service account authentication, configurable model/location, regression tests and live smoke-test command

Migration verification (2026-11-29): the official SDK is explicitly configured
for Vertex AI, original model/prompts/contracts are preserved, and the local
`.env` points to the supplied ignored credential JSON. Provider and scan failure
regression checks are in `api/tests/test_vertex_ai.py` and
`api/tests/test_scan_persistence.py`; live command and cloud setup are in
`api/README.md`. Live text and supplied crop-photo checks now pass using the local
`gemini-3.8-flash` / `global` override; the crop photo returns a valid
`needs_clarification` result. The SDK converts task literals into supported enums
without changing public schemas or prompts. No cloud IAM/billing configuration or
live farmer data was modified. Final SDK checks: 64 tests pass
(including 22 provider checks), 47 database tests skip; lint and strict types for
changed Python code pass, and OpenAPI is unchanged. The local environment is
Python 3.11; clean Python 3.12 dependency installation timed out. Full-project
mypy remains blocked by the locally missing `arq` package. The credential JSON
loads successfully and live generation confirms Vertex access to `thinkbee1`.
The complete browser/S3/database scan flow still needs deployment verification.
The isolated test Postgres remains
on port 55449 because shutdown permission was declined; stop it when permitted:
`/Applications/Postgres.app/Contents/Versions/18/bin/pg_ctl -D /private/tmp/thinkbee-vertex-pg stop -m fast`.

- [ ] BE: `AIProvider` interface and Gemini implementation, structured scan output, prompt versioning
- [x] BE: authenticated photo uploads, server-side EXIF stripping and resize, saved scan results and scan follow-ups
- [ ] BE: assistant thread endpoint with streaming
- [x] BE: add a text-only Macaney guest assistant with shared safety checks and Redis quotas
- [ ] BE: safety post-checks (required warning fields, confidence present)
- [ ] BE: WeatherProvider interface, OpenMeteo implementation, Redis geohash caching
- [ ] BE: Location-aware context builder for Gemini prompts (GPS + Farm location + Weather)
- [ ] BE: Daily briefing generator endpoint & automated morning alerts
- [x] FE: replace scan launch and capture forms with Ask ThinkBee. Compose text and photo questions immediately and keep saved scan results available in Records.
- [ ] FE: Ask Think Bee thread, feedback actions
- [ ] FE: Location permission modal & current weather widget on Home screen
- [ ] FE: Daily briefing card on Home screen
- [ ] AI unavailable state

## Phase 3: Records and reminders
- [ ] BE: records, sync push and pull, reminders and actions
- [ ] FE: timeline, entry detail, manual entry, drafts that sync
- [ ] FE: reminders list, swipe actions, create sheet, local notifications and push

## Phase 4: Community chat
- [x] Save and reload membership and text-message history for both official communities, with queued sends and retry deduplication
- [ ] BE: chat profiles, blocks, direct chats
- [ ] BE: spaces (groups, communities, topic rooms), roles, permissions module, system messages
- [ ] BE: messages, receipts, WebSocket gateway, Redis fan-out, presence and typing
- [ ] BE: uploads (presign, validation, EXIF strip, thumbnails), voice note limits
- [ ] BE: reports, mutes, moderator actions, admin console endpoints
- [ ] BE: push delivery
- [ ] FE: chat list, direct room, group and community room
- [ ] FE: outbox with idempotent retry, upload status states
- [ ] FE: camera and gallery send, voice note recorder, scan share card
- [ ] FE: space info, admin tools, rules screen, report and block flows
- [ ] FE: desktop three-pane chat
- [ ] Admin console (desktop)

## Phase 5: Pilot readiness
- [ ] Performance pass on throttled network and CPU
- [ ] Accessibility pass (screen reader, large text)
- [ ] Security review, NDPA checklist in `docs/SECURITY_PRIVACY.md`
- [ ] Expert review of AI prompts and sample outputs
- [ ] Moderation process review
- [ ] Analytics for the success measures in the PRD (privacy-safe)
- [ ] Pilot build, feedback loop, fixes

## Handoff — 2026-11-06

Supabase project URLs and key roles match. Live read-only checks passed for the publishable key, email provider, asymmetric JWKS and backend admin credential. Magic-link delivery and callback redirects still need a real browser sign-in during onboarding.

Implemented `POST /auth/bootstrap`, `GET /me`, UUIDv7 local accounts, unique farmer IDs, retry/concurrency handling and a shared active-account guard. The initial users migration was tested forward and backward in an isolated Postgres schema; run `alembic upgrade head` against the local app database before using these routes. No migration was applied to the configured app database in this session.

Validation: 29 API tests and 7 web tests passed; both lint/type checks and OpenAPI/type/mock generation passed. Local API checks used the existing Python 3.11 environment and Postgres 18; CI is configured for the required Python 3.12 and Postgres 17, with database integration tests enabled.

Next: users/profile editing, farms, farm units and account deletion. Working defaults: English (`en-NG`), one active Supabase account per browser profile, five configurable farmer-ID collision attempts. Full-stack role confirmed; some assets are missing and the team permits temporary online assets for future UI work.

## Handoff — profiles, farms and account deletion (2026-11-06)

Implemented owner profile/preferences editing; private farm and hive/crop-block CRUD; validated locations/details; client-ID creation retries; bounded pagination and configurable capacity limits. The owner-only profile supports onboarding now; avatar assignment and public profiles remain with the upload/chat work.

Account deletion atomically removes current profile and farm/unit data, disables the local identity and saves a durable job. The ARQ worker performs Supabase hard deletion after local cleanup, retrying provider failures. Account-row locks prevent a concurrent write from recreating deleted data. Later modules must add their data/media cleanup to this path before being enabled.

Validation: 75 API tests and 7 web tests passed, with lint/type checks, migration upgrade/downgrade, worker import, OpenAPI export and frontend type/mock generation. Tests used isolated Postgres schemas and mocked Supabase deletion; no live account or configured app database was modified. Local runtime remains Python 3.11/Postgres 18; CI targets Python 3.12/Postgres 17.

To use locally: apply `alembic upgrade head`, then run `arq app.worker.WorkerSettings` alongside the API with Redis and backend Supabase configuration. Defaults: English, 20 farms/account, 200 units/farm, pages of 50 (maximum 100), deletion polling each minute and configurable retries. Next roadmap task: FE app shell, floating navigation, desktop rail and theme switch.

## Handoff — app shell and themes (2026-11-07)

Pushed `api/farms-account-deletion` to origin, then implemented the shell on `web/app-shell`. Mobile has floating five-tab navigation with a raised Scan button; tablet/desktop has a keyboard-accessible rail that expands on hover/focus and can stay pinned. Scan and nested chat routes hide the shell navigation. Added a skip link, loading/error boundaries and an offline band.

Appearance defaults to the device theme, supports live device changes and light/dark overrides, and persists theme/rail preferences locally. Blocked storage leaves controls usable. Replaced fabricated Home activity with empty sections and corrected the shared font bindings and text colours. No new imagery was needed; no Figma file was supplied, so the shell follows `UI_DESIGN.md`.

CI follow-up: the mobile failure was the page-width assertion before the Records click. The 24px entrance translation temporarily widened the 390px page to 414px. The main region now clips horizontal animation overflow while retaining vertical scrolling. A regression test pauses real entrances and checks page width at 0%, 50% and 99% on Home and Records in all four viewport/theme projects; the existing navigation assertion remains intact.

Validation: lint, TypeScript, 16 unit tests, a production Webpack build and 20 Chrome browser tests passed. Browser checks covered 390px/1440px in light/dark, tablet rail pinning, keyboard navigation, reduced motion, offline settings, denied storage, 400ms network latency, 4x CPU throttling and 200% text size. Reviewed all four Home screenshots. Initial Home JavaScript is 168.1 KB gzipped against the 170 KB limit; the check and browser suite now run in CI. Turbopack remains blocked by this host's process/port restrictions; Webpack is the verified fallback.

Next: FE onboarding (splash, welcome, Supabase email/magic link auth, profile, add farm), including live callback/sign-in validation. Full offline reload and service-worker caching remain with the following PWA task; this shell only handles offline status and preferences on an already loaded page.

## Handoff — onboarding (2026-11-07)

Pushed `web/app-shell` to origin, then implemented onboarding on `web/onboarding`: logo splash, three welcome panels with temporary credited photos, email links with resend cooldown, explicit PKCE callback handling, profile preview, optional farm setup with hive/crop units, account/farm display in Me and sign-out. Profiles and farm locations use the existing owner-only API contract. Avatar uploads remain with the upload pipeline; no permissions are requested before a feature needs them.

Profile/farm drafts are saved locally before network writes. Submitted jobs retain client IDs and resume after reload/reconnect, including partial farm/unit success. Sign-out asks before discarding unsynced drafts and clears the private setup cache. App code never persists Supabase credentials. Theme controls wait for initialization so slow-load clicks are not lost. Home stays at 168.7 KB gzipped.

Validation: lint, TypeScript, 31 unit tests, production Webpack build and 48 Chrome browser checks passed (44 shell/onboarding checks plus four sign-out confirmation checks). Coverage includes direct/root callbacks, stale links, API failures, blocked storage, interrupted requests, offline drafts, light/dark at 390px and 1440px, keyboard/tablet behavior, slow network, 4x CPU and 200% text. Reviewed onboarding screenshots. CI now generates API types/mocks before building the web app.

Live validation: Supabase accepted one email-link request to the supplied test address with HTTP 200. The test window returned to Home, but no local account was created in the isolated database at the last check; the live callback remains unverified. Root callbacks are now handled and tested with mocks. Confirm the deployed origin's `/auth/callback` URL in Supabase's redirect allowlist and open the email link in the same browser that requested it. No test address, link, token or session dump is committed.

The live API used a separate local `thinkbee_onboarding` database on the existing test Postgres cluster (port 55439), with the existing migrations applied; the configured app database was not changed. Local preview uses port 3000 with API port 8000. Next roadmap task: FE PWA manifest, service worker, offline page and install prompt. Full offline reload remains unimplemented until that task.

CI fix validation: the animation regression reproduced 414px overflow on the 390px viewport in both mobile themes before the CSS fix. After the fix, lint, TypeScript, 31 unit tests, the production Webpack build and all 52 Chrome browser checks passed, including the new animation checks and existing Records navigation. Reviewed all four Home screenshots; Home JavaScript remains 168.7 KB gzipped. Both profile-preview `break-words` classes now use Tailwind's canonical `wrap-break-word`. PWA work has not started.

## Handoff — PWA and Think Bee brand kit (2026-11-07)

Implemented the installable PWA: manifest and shortcuts, supplied standard/maskable/Apple/notification icons, a Serwist worker, offline navigation fallback, bounded image/page caches, waiting-worker update notice, push notification routing and persistent-storage request after installation. Authenticated requests, auth routes and API reads are never placed in service-worker caches; local feature data continues to belong in Dexie.

Me now shows the browser install card only after a saved scan or sent message calls `markPwaMeaningfulUse`; Android/Chromium uses `beforeinstallprompt`, while iPhone shows Safari Share → Add to Home Screen guidance. Those qualifying scan/chat actions land in later phases, so tests seed the marker for now. Offline Home reload and the standalone offline page work in production. Product-facing Macaney logo uses were replaced with the supplied Think Bee wordmark and short mark; the Macaney PNG remains available for creator attribution.

Validation: lint, TypeScript, 41 unit tests, production Webpack/Serwist build, bundle check and all 60 Chrome browser checks passed at 390px/1440px in light and dark. Browser coverage includes install dismissal, manifest/icons, service-worker control, cached Home reload and offline fallback. Reviewed the updated onboarding and Home screenshots. Initial Home JavaScript is 169.989 KB gzipped against the 170 KB limit. On this nearly full workstation the final build used `NEXT_DISABLE_WEBPACK_CACHE=1`; the option only disables disposable Webpack cache and does not change the application output.

Next roadmap task: FE app lock (PIN or biometrics where available).

Follow-up audit: service-worker startup had depended on the Me route client chunk being loaded or prefetched. It now starts from the global shell, while the heavier PWA runtime is deferred to keep Home below budget. The document captures early `beforeinstallprompt` events so the Me install card does not miss them. Added a fresh-Home regression test that blocks Me loading. Validation: lint, type check, 42 unit tests, production Webpack/Serwist build, 169,997 bytes of initial Home JavaScript and 12 targeted Chrome PWA checks across mobile/desktop and light/dark.

## Handoff — PWA verification and deployment fixes (2026-11-07)

Fixed all seven audit findings: every production build selects Webpack; callback parameters and signed image sources stay out of runtime caches; worker activation removes old private cache entries; optimized public images remain available offline; page/RSC requests have a four-second response deadline and recover from server errors; already-installing workers show the update notice; the offline recovery action has its required styling; and install errors show feedback with a retry path while single-use prompts cannot be submitted twice.

Fixed clean deployment builds by generating ignored API types before build, type check and dev startup from the versioned FastAPI contract snapshot in `web/lib/api/openapi.json`. CI exports the backend independently and checks the snapshot for drift. This resolves the missing-schema errors and the consequent implicit `any` on farm rows. TypeScript declarations, mocks and service workers remain generated and ignored. Browser API mocks now cover service-worker requests, and lint ignores generated browser reports.

Validation: production build passed with `schema.d.ts` removed beforehand; lint, type check, 66 unit tests, the Home bundle budget and all 88 Chrome browser checks passed. Browser coverage includes real proxy-injected outages and stalled requests, callback/signed-image cache exclusions, worker updates and cache cleanup, optimized-image offline recovery, install rejection/retry, and onboarding/shell regressions in light/dark at 390px and 1440px. Native installation on physical Android/iPhone devices remains a manual check; qualifying scan/message actions remain in their later roadmap phases.

## Handoff — entry screens, password auth and offline recovery (2026-11-08)

Updated welcome and authentication screens to use transparent, theme-appropriate supplied logos, photo collages and the reference's rounded mobile form sheet. Registration collects name, email, matching passwords and age confirmation; Supabase handles verification, password sign-in and password recovery. New authentication routes are excluded from service-worker caches, passwords remain in memory, and the registration name only suggests a profile the farmer must confirm. Documentation now describes the password flow consistently.

Fixed the earlier CI fallback failure by disabling Serwist's reload on reconnect and using a full document navigation from the offline screen to cached Home. The regression checks cover a reconnect during an in-flight fallback, uncached offline navigation and recovery without a network connection.

Validation: lint, TypeScript, all 74 unit tests, a fresh production Webpack/Serwist build, the 169.8 KB Home JavaScript budget and all 116 Chrome browser checks passed. Browser checks ran with zero retries in 8.1 minutes at 390px/1440px in light and dark, including offline/slow-network paths, recovery, private cache exclusions and setup sync. Reviewed welcome, registration, sign-in and Home screenshots in all four combinations. The overnight artifacts contained browser-launch failures and long gaps between trace events; none recurred in the fresh run with system sleep inhibited. No additional application defect was reproduced. Authentication transport used synthetic fixtures; live email-link completion and physical-device installation remain manual checks.

Next roadmap task: FE app lock (PIN or biometrics where available).

## Handoff — dependency and setup audit (2026-11-12)

Updated Next.js and its ESLint config to 16.4.6, Vitest to 4.1.12, and affected nested Zod/glob/minimatch dependencies. A clean offline `npm ci` passed. Both npm and Python dependency audits report no known vulnerabilities. The API now uses a universal constraints lock in local setup, CI and Docker; patched pytest/pytest-asyncio versions are tested on Python 3.12.16. The local API virtual environment was rebuilt with Python 3.12, and async fixture loop scope is explicit.

Docker contexts exclude local environment files, the web builder accepts public configuration as build arguments, and MinIO setup stops on the first failure. Setup instructions include migrations and the account-deletion worker. Agent instructions now match the implemented email/password verification and recovery flow. CI scans both dependency locks and allows 25 minutes for the four browser projects.

Validation: web lint, type check, 98 unit tests, production Webpack/Serwist build and the Home budget passed (168.4 KB gzipped). All 188 Chrome browser checks passed with no retries at 390px and 1440px in light and dark, including app lock, platform authenticator assertions, recovery failures, cross-tab cooldowns, offline drafts, blocked storage, delayed scripts and slow network/CPU. Reviewed lock screenshots in all four combinations. API lint, strict types, dependency compatibility, all 75 tests with no database skips, migration graph, worker import and the unchanged OpenAPI snapshot passed. Database tests used isolated schemas in temporary PostgreSQL 18; CI targets PostgreSQL 17. No configured application database or live account was modified.

The existing app-lock implementation is now checked off. Physical Android/iPhone installation and native device-unlock prompts, live Supabase email flows, and actual Docker image builds remain separate verification steps; Docker is unavailable on this host. The next unchecked feature task is the phase 2 AI provider interface and Gemini implementation.

## Handoff — registration without email confirmation (2026-11-12)

The team explicitly deferred email verification because the temporary mail service prevented farmers from completing registration. Successful registration now returns to `/sign-in?registered=1` with an account-created message. Farmers enter their email/password to start setup. `NEXT_PUBLIC_AUTH_REQUIRE_EMAIL_CONFIRMATION` defaults to false; the public Supabase settings check confirmed that email is enabled and autoconfirm is now on after the team changed the dashboard setting.

Registration uses an isolated SDK client with no session persistence, refresh or URL detection. Its implicit signup request works with Supabase autoconfirm, and its temporary session is never copied into application state or browser storage. The client is disposed after the response. The main SDK singleton retains PKCE recovery, session persistence and refresh. Existing unconfirmed accounts show an activation message and need an explicit admin step. A hosted setting mismatch does not report registration as ready for password sign-in. No backend endpoint, schema or token-verification change was needed; future code verification remains separate work.

Validation: lint, TypeScript, 103 unit tests, production Webpack/Serwist build and the 168.4 KB initial Home JavaScript budget passed. All 52 focused Chrome browser checks passed without retries at 390px/1440px in light/dark, covering session isolation, manual password sign-in, registration failures, setting mismatch, recovery callbacks, offline state, setup sync and sign-out. Run crypto-heavy unit tests separately from browser workers on resource-constrained machines. Set the public flag to false for Vercel and deploy this branch before using the new flow in production. Password recovery still needs email delivery.

## Handoff — account startup and database readiness (2026-11-13)

- [x] Allow idle API startup during sign-in, retain the SDK session on retry, and distinguish account-service failures from offline feedback.
- [x] Bound database connection/readiness checks and return safe 503 errors for database authentication, connection, timeout and schema failures.

Public Render responses took 34–37 seconds while the frontend stopped account requests at 15 seconds. Bootstrap and the initial profile read now allow a configurable 90 seconds (`NEXT_PUBLIC_ACCOUNT_TIMEOUT_SECONDS`, 15–180), with progress feedback after eight seconds. Ordinary writes retain the 15-second deadline. Bootstrap remains idempotent. `/health/ready` now checks connectivity and the user/profile schema without fetching farmer data; `/health/live` remains independent of the database. Readiness and connection deadlines default to five and ten seconds respectively. The OpenAPI snapshot and deployment notes describe this change; no schema migration is introduced.

Validation: web lint, TypeScript, 109 unit tests, production Webpack/Serwist build and the 168.4 KB Home budget passed. All 44 focused Chrome browser checks passed without retries at 390px/1440px in light/dark, including a 20-second bootstrap response, service failure/retry without login, password registration/recovery and offline setup. Reviewed the service-error screenshots in all four combinations. API lint, strict types and the full 83-test database suite passed; the subsequently added readiness-deadline regression passed with all eight health tests against the isolated test database. No live farmer account or hosted database was modified.

Deploy both frontend and API after merge. Live authenticated bootstrap and hosted database configuration still need verification; the previous readiness endpoint could not establish that the database was usable. Render logs or a connected Render integration are needed if a warmed-up retry still fails. The next feature task remains phase 2's AI provider interface.

### Follow-up — reuse the callback account query

- [x] Share the account query between the sign-in callback and setup page, and check request counts after the destination account data renders.

CI exposed a race in the original startup assertion: callback navigation was complete before the profile page's separate `useAccount` fetch started. The callback now uses the same owner-keyed TanStack query as setup, inheriting the existing 30-second freshness and disabled automatic retries. Setup reuses the successful result instead of bootstrapping again. Failed requests remain retryable and sign-out still clears the provider's query cache. Browser assertions now wait for the farmer ID before checking counts: one request on success, two after a failed attempt and explicit retry.

Validation: lint, TypeScript, 109 unit tests, production build and the unchanged 168.4 KB Home budget passed. Startup/retry checks passed twice in each of the four viewport/theme combinations (16 runs), followed by all 36 onboarding checks, with no retries. CI must rerun on the new commit; the earlier local assertion was insufficient because it checked navigation before destination data readiness.
