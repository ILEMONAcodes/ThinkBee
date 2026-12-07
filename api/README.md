# Think Bee API

FastAPI service for authentication, farms, scans, records, reminders, chat, uploads, push and moderation.

Supabase Auth owns sign-in and sessions. The API accepts Supabase bearer tokens, maps their `sub` claim to a local user and never issues authentication tokens itself. Keep `SUPABASE_SERVICE_ROLE_KEY` backend-only.

Python 3.12 is required. Copy `../env/api.env.example` to `.env`, then install the development dependencies and run:

```sh
python3.12 -m venv .venv
. .venv/bin/activate
pip install -c requirements.lock -e '.[dev]'
alembic upgrade head
uvicorn app.main:app --reload
```

Apply migrations to the target database before starting a new release. The migration for official chat communities provisions Beekeepers and General Farmers, including their cover images.

Quality checks: `ruff check .`, `mypy app tests`, and `pytest`.

`requirements.lock` pins runtime and development dependencies across supported platforms. Use it as constraints for both `pip install -c requirements.lock .` (production) and the editable development command above; production does not install the optional test tools. To refresh the lock with uv installed, run `uv pip compile pyproject.toml --extra dev --universal --python-version 3.12 -o requirements.lock`, then run the full checks and `pip-audit --disable-pip --no-deps -r requirements.lock`. CI audits both the Python lock and the npm lock on every run.

Export the current OpenAPI schema with `python scripts/export_openapi.py --output openapi.json`.

## Supabase Auth

Create or select a Supabase project, enable the Email provider and temporarily turn **Confirm email off** for the pilot. Set the web build's `NEXT_PUBLIC_AUTH_REQUIRE_EMAIL_CONFIRMATION=false`. Registration returns to password sign-in without an email step. Keep production and local `/auth/callback` URLs in the Supabase Auth redirect allowlist for recovery and older links. The browser owns registration, sign-in, recovery and session refresh through `@supabase/supabase-js`; this API only verifies access tokens. No social sign-in is used. Earlier unconfirmed accounts need explicit admin activation; changing the project setting does not activate them.

Set `SUPABASE_URL` to the project URL. `SUPABASE_JWT_ISSUER` normally stays empty so it derives as `<SUPABASE_URL>/auth/v1`, and `SUPABASE_JWT_AUDIENCE` defaults to `authenticated`. The verifier fetches asymmetric signing keys from the project's JWKS endpoint, caches them briefly, and refreshes once when a token references an unknown key ID.

Protected application routes depend on `require_current_user` from `app.modules.auth.service`. It validates the Supabase identity and loads the local account on every request, rejecting suspended or deleted users. Bootstrap alone depends on `require_authenticated_identity` from `app.core.security`, which validates the signature, algorithm, issuer, audience, expiry, issued-at time, authenticated role and UUID subject. The service-role key is never used to verify browser tokens and must never leave the backend.

Local tests use generated signing keys and do not need a live Supabase project. A deployment smoke test requires real project values, registration returning to sign-in, explicit password sign-in and profile setup. Password recovery remains a separate email-delivery check.

## Farmer accounts

Run `alembic upgrade head` against the local development database before using account routes. After Supabase sign-in, call `POST /api/v1/auth/bootstrap` with the current access token. It returns `{user, is_new}` and safely handles repeated or concurrent requests. `GET /api/v1/me` checks the current session and account status; `409 auth_bootstrap_required` means the client should bootstrap first.

Farmer IDs use `TB-` plus eight random Crockford base32 characters. Database constraints keep both the Supabase subject and farmer ID unique. `FARMER_ID_MAX_ATTEMPTS` bounds collision retries (default 5); `DEFAULT_LOCALE` defaults to `en-NG`. The API creates no Supabase session and stores no credentials or authentication email.

Postgres integration tests require an explicit `TEST_DATABASE_URL`. They create and clean up a unique schema per test and never fall back to the application's `DATABASE_URL`. Use a dedicated local test database, then run:

```sh
TEST_DATABASE_URL=postgresql+asyncpg://thinkbee:thinkbee@localhost:5432/thinkbee_test pytest
```

Without this variable the database integration tests are skipped; CI supplies a Postgres service and runs them. The suite covers real signed bearer tokens, bootstrap retries and concurrency, farmer ID collisions, suspended/deleted accounts, and migration upgrade/downgrade.

## Profiles, farms and deletion

After migrating, `PATCH /api/v1/me` edits language preferences. `GET/PATCH /api/v1/me/chat-profile` manages the owner's display name, bio, area and visibility choices. Avatar keys cannot be assigned until the validated upload pipeline is implemented. Public profile lookup and blocking remain in the chat phase.

Farm and unit CRUD routes are listed in `docs/API_SPEC.md`. Creates require a caller-generated `client_id` UUID for retries. Lists use bounded cursor pagination; farms and exact saved pins are visible only to their owner. A hive belongs to a bee/mixed farm and a crop block to a crop/mixed farm. Every authenticated write holds the account lock until commit so deletion cannot race with a new write.

`DELETE /api/v1/me` removes local profile and farm data, immediately disables the local account, and persists a deletion job. It returns `202` with a pending/completed status. **Run the worker alongside the API** to finish Supabase deletion:

```sh
arq app.worker.WorkerSettings
```

The worker needs the same database settings as the API, Redis, and the backend-only Supabase service-role key. It checks pending jobs each minute and retries failures with bounded backoff. Jobs survive Redis/worker restarts; no browser session is required. Tests mock the Supabase Admin endpoint and never delete a live account. Do not start the worker against a live environment merely to run tests.

An already-deleted Supabase user completes the job; arbitrary provider errors remain pending. Monitor overdue rows in `account_deletions` and fix configuration/provider issues if requests remain pending. Log only status/error codes, never profile data, keys or provider response bodies. The frontend must clear local data and its Supabase session after deletion is accepted. As later features add private data, extend `users/deletion_service.py` and its tests before enabling them.

For photo checks, configure the API's private S3 bucket and credentials using `env/api.env.example`. Configure Vertex AI as described below. The browser uploads to the API with its Supabase bearer session. The API re-encodes each photo before storage and keeps the scan record even if analysis is unavailable. The account deletion worker needs list and delete permission for scan photos.

## Gemini on Vertex AI

The official `google-genai` SDK is initialized with `vertexai=True`, project
`thinkbee1` and location `global`. The SDK calls Vertex AI and owns ADC token
refresh. AI Studio API keys and prepaid balances are not used. Existing prompts,
WebP image input, structured JSON validation, safety checks,
one retry for invalid output, routes and response schemas are preserved. Streaming
continues to yield a complete validated answer; daily briefing generation is not
yet implemented. Audio input is not part of the current provider interface.

The default model is `gemini-3.8-flash`. Set these in your local `api/.env`:

```dotenv
GOOGLE_CLOUD_PROJECT=thinkbee1
GOOGLE_CLOUD_LOCATION=global
GOOGLE_APPLICATION_CREDENTIALS=./vertex-key.json
GEMINI_MODEL=gemini-3.8-flash
```

The local credential file identifies service account
`thinkbee-gemini-key@thinkbee1.iam.gserviceaccount.com`. Project comes from its
`project_id`; the JSON has no model/location setting. The private key stays in
the JSON, never in `.env` or application
logs. `vertex-key.json` and `vertex.json` are excluded from Git and Docker builds.
Run the API and smoke command from `api/` so the relative credential path resolves.

`GCP_PROJECT_ID` and `VERTEX_LOCATION` are supported aliases; `GOOGLE_CLOUD_*`
names take precedence. Leave `GOOGLE_APPLICATION_CREDENTIALS` empty/unset to use
local `gcloud auth application-default login`, workload identity, or an attached
Google Cloud service account. Credential discovery runs off the async event loop;
the SDK manages refresh and async generation. Remove obsolete `GEMINI_API_KEY`.

For Render, add `vertex-key.json` under Environment → Secret Files. Set these
exact Environment Variables, replacing any older model/location values:

```dotenv
GOOGLE_CLOUD_PROJECT=thinkbee1
GOOGLE_CLOUD_LOCATION=global
GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/vertex-key.json
GEMINI_MODEL=gemini-3.8-flash
```

Render mounts [secret files](https://render.com/docs/configure-environment-variables#secret-files)
at `/etc/secrets/<filename>`. Choose **Save and deploy**, wait until the service
is live, then create a new scan. Existing failed scans do not rerun when opened.
Explicit environment values override code defaults, so updating code alone will
not replace an old `GEMINI_MODEL` or `GOOGLE_CLOUD_LOCATION` value.

For other external hosts, use the secret file's actual runtime path. Do not copy
the JSON into the repository or image. Install dependencies using
`pip install -c requirements.lock -e '.[dev]'`, then restart/redeploy the API.

A Google Cloud administrator must ensure billing is active for `thinkbee1`,
enable Vertex AI and grant the service account access:

```sh
gcloud services enable aiplatform.googleapis.com --project=thinkbee1
gcloud projects add-iam-policy-binding thinkbee1 \
  --member=serviceAccount:thinkbee-gemini-key@thinkbee1.iam.gserviceaccount.com \
  --role=roles/aiplatform.user
```

For local user ADC instead of the JSON file, clear the credential-path setting:

```sh
gcloud auth application-default login
gcloud auth application-default set-quota-project thinkbee1
```

The calling identity also needs `serviceusage.services.use` for quota/billing
(for example via `roles/serviceusage.serviceUsageConsumer`).

Run this single command from the repository root for a live structured response
(incurs a small API usage charge):

```sh
(cd api && .venv/bin/python -m scripts.check_vertex_ai)
```

From `api/`, add `--photo ../web/public/photos/glossy-leaves.webp` to exercise the
scan prompt and schema with a supplied normalized crop photo. The smoke command
exits nonzero on auth, HTTP or schema failures, without printing credentials or
provider response bodies. It does not write database records or upload to S3.

Google documents that new/inactive
Vertex projects are blocked from `gemini-3.6-flash` starting November 19, 2026:
[Vertex model access notice](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/3-6-flash).
If the smoke call returns 404, verify your project's model access and region;
HTTP 403 requires checking API enablement and IAM.

For `thinkbee1`, the live test of `gemini-3.6-flash` in `us-central1` returned
HTTP 404. Code defaults, examples and the local `.env` now use the supported
`gemini-3.8-flash` / `global` pair shown above.

See [3.8 Flash model and region availability](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/3-8-flash).
Prompts and public response schemas remain unchanged.

Scan failure logs include a controlled `reason`, `provider_status` and exception
class. `credentials_unavailable` identifies credential discovery/refresh failure;
`provider_unavailable` with status 404 points to model/location availability,
while 403 calls for checking IAM/API enablement. `invalid_output` and
`unsafe_output` mean generation returned unusable advice after one retry.
Raw provider messages and credential contents are never logged.

Verified live on November 29, 2026: the text smoke test passed structured JSON
validation, and the supplied crop photo returned a valid `needs_clarification`
scan result. The provider passes schemas through SDK `response_schema` so
Pydantic single-value literals become Vertex-supported enums; public response
schemas and server safety validation are unchanged. Restart the API after editing
its environment; mirror these settings on the deployed service. Local verification
does not confirm hosted configuration or a successful hosted scan.

To exercise the guest answer path with your local Vertex settings,
run `python -m scripts.check_vertex_ai --guest` from `api/`. It calls Vertex once
for the sample question, with the provider's normal retry for invalid output.
It bypasses guest quotas and stores no conversation. Both guest and signed-in
assistant failures log the controlled reason, provider HTTP status, and
exception class without recording the question or raw provider response.

## Records and conversation deployment

Run `alembic upgrade head` before deploying the new web client. Migration
`20261130_0005` adds records, scan/thread links and message retry/result fields.
Existing scans remain unchanged; older unlinked discussions are retained without
guessing a scan association. Both general AI and scan follow-ups use the same
Vertex configuration described above. Reminders are not implemented in this change.

Question history uses `AI_HISTORY_MESSAGES` (default 20) and `AI_HISTORY_CHARS`
(default 16000 per scan/context and recent conversation section). Provider failures
persist a failed user question and return a safe 503; retry the same client ID.
Never use application logs as the conversation store: private text/photos belong
in authenticated history, and logs contain exception classes only.
