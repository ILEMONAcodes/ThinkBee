# Think Bee

From a question in the field to a record you can return to.

**Built and maintained by [ILEMONAcodes](https://github.com/ILEMONAcodes) for Macaney.**

A farmer notices damage on a leaf. A beekeeper sees something unfamiliar in a hive. The first question is usually simple: what should I check next?

Think Bee brings photo checks, farming conversations and field records into one place. It is built for farmers and beekeepers in Nigeria, with plain-language guidance, private history and room to keep asking questions as things change.

It runs as a Progressive Web App: a website that can be installed on a phone, with layouts for both mobile and desktop.

## A scan is the beginning of a conversation

Imagine finding damaged leaves on a cassava plant. In Think Bee, you can:

1. Choose **Crop** and add photographs of what you see.
2. Read the possible causes, the AI's confidence and the suggested next steps.
3. Ask follow-up questions in a conversation attached to that scan.
4. Return through **Records** to review the findings or continue the discussion.
5. Confirm a field log when you want to record an observation or work you actually carried out.

The same flow supports hive checks. For questions that do not begin with a photograph, **Ask Think Bee** starts a general conversation about crops or beekeeping, with an optional farm or hive context.

Advice stays attached to its context. Recording work requires the farmer's confirmation.

## What is built

| Area | What it does |
| --- | --- |
| Accounts and farms | Email/password sign-in, private profiles, farm setup, hives and crop blocks. |
| Crop and hive scans | Photo uploads, AI guidance, confidence levels, warnings and stored results. |
| Ask Think Bee | General farming questions and saved conversations that can be reopened later. |
| Scan follow-ups | One conversation per scan, with the original findings and relevant earlier messages available as context. |
| Records | A dated timeline of scans and confirmed field logs, plus AI conversation history. |
| Drafts and weak connections | Local question and log drafts, queued submissions, retry handling and access to previously loaded history. |
| Device privacy | An optional PIN/device lock, account-scoped local data and sign-out confirmation before unsynced drafts are cleared. |

The project is in active MVP development. Community discovery and messaging foundations are in place. Reminder workflows, weather-based briefings and the wider community chat feature set remain part of the [roadmap](docs/ROADMAP.md).

## The thinking behind it

**Keep the language useful.** A farmer should be able to understand the answer and decide what to check next.

**Keep uncertainty visible.** Photo guidance gives likely causes and a confidence level. Serious or uncertain cases need an expert; treatment advice carries safety reminders.

**Keep the history.** A useful answer should still be there when the farmer returns with another question. Saved conversations retain their confidence and warnings.

**Build around unreliable signal.** Questions and field logs are saved on the device before submission. Retries use the same identifiers to prevent duplicate entries. AI generation needs a connection; loaded history and local drafts remain useful offline.

**Keep private information private.** Uploaded photos have their metadata, including GPS data, stripped on the server. Farm records and AI discussions belong to the signed-in account. Community messaging has a separate place in the app.

## How it is built

This repository contains my work across the web app, API, AI integration, offline storage and shared interface design.

| Layer | Technology |
| --- | --- |
| Web app | Next.js App Router, React and strict TypeScript |
| Interface | Tailwind CSS, shared design tokens, Phosphor icons and motion |
| API | FastAPI, Pydantic, async SQLAlchemy and Alembic |
| Authentication | Supabase Auth, with session validation in the API |
| Data | PostgreSQL and Redis |
| AI | Google Gemini through Vertex AI and a replaceable provider interface |
| Offline support | Dexie/IndexedDB for private local data; Serwist for the PWA shell |
| Photo storage | Private S3-compatible storage; MinIO for local development |
| Tests | Vitest and Playwright for the web app; Pytest and httpx for the API |

Google Gemini supplies the model. Think Bee supplies the application context, validates the responses and stores the conversation and records. The AI runs through the backend using Google Cloud credentials.

## Run it locally

You will need **Node.js 24**, **npm 11**, **Python 3.12**, **Docker Compose**, a Supabase project and Vertex AI access for live AI responses. The repository pins Node and Python versions in [`.nvmrc`](.nvmrc) and [`.python-version`](.python-version).

### 1. Configure your environment

Copy these templates and fill in your own values:

| Template | Local file |
| --- | --- |
| [`env/web.env.example`](env/web.env.example) | `web/.env.local` |
| [`env/api.env.example`](env/api.env.example) | `api/.env` |

The web app needs the API URL and Supabase public configuration. The API needs its database, storage, Supabase and Vertex AI configuration. Keep service-role keys and Google credential files on the backend, outside Git.

For local photo uploads, match the API's S3 settings to the MinIO credentials and bucket in [`compose.yaml`](compose.yaml). Detailed authentication and Vertex setup is in the [API guide](api/README.md).

### 2. Start the local services

From the repository root:

```sh
docker compose up -d
```

This starts PostgreSQL, Redis and MinIO, and creates the private local photo bucket.

### 3. Start the API

In a separate terminal, using the local database configuration:

```sh
cd api
python3.12 -m venv .venv
. .venv/bin/activate
pip install -c requirements.lock -e '.[dev]'
alembic upgrade head
uvicorn app.main:app --reload
```

The API runs at `http://localhost:8000`. Apply migrations before starting a release against a new database schema.

### 4. Start the web app

In another terminal:

```sh
cd web
npm ci
npm run dev
```

Open `http://localhost:3000`.

The pilot uses email/password registration with email confirmation temporarily disabled. Configure Supabase's confirmation setting and redirect URLs as described in the [web guide](web/README.md).

### 5. Run the account-deletion worker

With the same API environment activated in another terminal:

```sh
arq app.worker.WorkerSettings
```

The worker completes queued account deletion in Supabase and photo storage. It uses the API's database, Redis and backend credentials.

## Hosting

The hosted setup uses Vercel for the web app and Render for the API. Set `NEXT_PUBLIC_API_URL` when building the web app. On the API, configure `DATABASE_URL`, Vertex credentials and `ALLOWED_ORIGINS` for the web address, then apply database migrations before starting the release.

`/health/ready` checks database/schema readiness; `/health/live` confirms that the API process is running. Account startup allows extra time for an idle hosted service to wake. Hosting and authentication details are in the [web](web/README.md) and [API](api/README.md) guides.

## Find your way around

| Location | What is inside |
| --- | --- |
| [`web/`](web/) | The installable app, screens, client data and offline behavior |
| [`api/`](api/) | The backend, AI/storage providers, database migrations and tests |
| [`design/`](design/) | Shared colors, spacing and motion foundations |
| [`prompts/`](prompts/) | AI prompt specifications and task guidance |
| [`assets/`](assets/) | Supplied brand assets and visual references |
| [`docs/`](docs/) | Product requirements, architecture, API contracts and build decisions |

For the product direction, start with the [requirements](docs/PRD.md) and [roadmap](docs/ROADMAP.md). For the engineering, read the [architecture](docs/ARCHITECTURE.md), [API contract](docs/API_SPEC.md) and [data model](docs/DATA_MODEL.md). The [AI safety rules](docs/AI_SAFETY.md) and [offline design](docs/PWA_OFFLINE.md) explain the choices behind the experience.

Setup and verification commands live in the [web guide](web/README.md) and [API guide](api/README.md). Database integration tests use an explicit `TEST_DATABASE_URL`; CI runs them alongside browser tests for mobile and desktop in both themes.

If you are contributing, read [`AGENTS.md`](AGENTS.md) and the [Git workflow](docs/GIT_WORKFLOW.md) before making changes.
