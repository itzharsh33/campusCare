# CampusCare AI

CampusCare is a university self-service support portal for the ServiceNow Virtual Co-Innovation Day challenge, **PS 04 — Self-Service Support Portal**. Its goal is to make finding support simple and human. The primary student journey goes from a concern about semester fees, coursework, and stress to a verified support resource, a preliminary eligibility check, and a saved checklist of next steps.

The reference campus, Northbridge University, is fictional. Its policy texts, email addresses, and login accounts are demonstration data.

## What is included

- An authenticated student portal with a service directory, the University AI Support Assistant, a rules-based eligibility checker, saved plans, and private My Sources workspaces.
- An administrator workspace for university policies, resource and department listings, and policy-linked eligibility questions and rules.
- A real OpenAI integration in Python for indexing and answering questions. Missing model credentials produce a configuration error. The independently published resource library and eligibility engine can operate while AI is unavailable.
- Twelve support resources, seven departments, ten fictional text-searchable policies, four eligibility schemes, three study PDFs, and a 16-question RAG evaluation set.

```text
frontend/        Next.js App Router, React, TypeScript, Tailwind, shadcn/ui primitives
backend/         Express, TypeScript, Prisma, migrations and seed commands
ai-service/      FastAPI, OpenAI, extraction, hybrid retrieval and Python tests
data/            Fictional policies, study samples, seed catalog and evaluation set
docs/           Demo, pitch, setup checklist and verification details
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [the demo guide](docs/DEMO.md), [the pitch outline](docs/PITCH.md), and [the implementation report](docs/IMPLEMENTATION.md).

## Set up Supabase

1. Create a dedicated Supabase project. In **Connect**, copy a Prisma-compatible runtime connection string and a direct or session-pooler string for migrations. Use a session pooler when your network cannot reach the IPv6 direct endpoint. Keep TLS enabled, URL-encode the PostgreSQL password, and give Prisma a modest connection limit. A transaction pooler URL for Prisma normally uses `pgbouncer=true&connection_limit=5`. See the Supabase connection panel for the current username, ports, and hostnames.
2. In **Storage**, create private buckets named `university-policies` and `student-sources`. Leave public access disabled. The backend service role is the sole client for object storage. Use Supabase's privileged backend key for `SUPABASE_SERVICE_ROLE_KEY`. The API enforces signed sessions, document scope and file ownership before asking Storage for a 90-second signed download.
3. The Prisma migration creates pgvector, relational tables, indexes and RLS settings. It runs using the migration connection. The server database accounts must be able to read and write the application tables. The frontend does not use the Supabase Data API. Ensure restricted database and storage credentials stay server-side.

## Local setup in Windows PowerShell

Install Node.js 22 LTS, npm, Python 3.11 or 3.12, and Git. Use separate shells for the services.

```powershell
cd backend
Copy-Item .env.example .env
npm ci
```

Set `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env`. Set independent random values of at least 32 characters for `SESSION_SECRET` and `AI_SERVICE_KEY`. Set all three `DEMO_*_PASSWORD` values to distinct passwords of at least 12 characters. The two student accounts default to `student@campuscare.example` and `student2@campuscare.example`. The administrator defaults to `admin@campuscare.example`. The corresponding email variables override those accounts before seeding.

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

In a new shell from the project root:

```powershell
cd ai-service
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Set `DATABASE_URL` for Python to a PostgreSQL connection string for the same database. Set `AI_SERVICE_KEY` to the exact value in Express, and set `OPENAI_API_KEY` **in this file only**. Defaults are `OPENAI_CHAT_MODEL=gpt-4o-mini`, `OPENAI_EMBEDDING_MODEL=text-embedding-3-small`, and `OPENAI_EMBEDDING_DIMENSIONS=1536`. Both query and document embeddings must use the same model. Changing models requires a planned reindex and a matching schema if the dimension changes.

```powershell
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Once Express and FastAPI are listening, index the published policy corpus:

```powershell
cd backend
npm run db:index
```

The seed command uploads and verifies originals. The indexing command sends them through the same pipeline used by admin uploads. Re-running it skips completed policies, and retries pending and failed policies. A fresh id is required for a new revision of a policy with changed content. Review and reattach eligibility rules to a revised policy before making them current.

In another shell:

```powershell
cd frontend
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000` and sign in with one of the accounts you configured. If you change the frontend host, set the exact `WEB_ORIGIN` in Express and rebuild/restart the proxy as appropriate. On macOS/Linux, replace `Copy-Item` with `cp` and use `.venv/bin/python`.

## Deploy to Vercel, Render, and Supabase

Complete Supabase setup, push the repository to your GitHub account, and configure the following services. Use hosted HTTPS URLs for browser-facing traffic.

| Service | Root | Build | Start | Health |
| --- | --- | --- | --- | --- |
| Vercel web | `frontend` | `npm ci` and `npm run build` | Next.js preset | Web root |
| Render Express web service | `backend` | `npm ci --include=dev && npm run build` | `npm start` | `/health` |
| Render FastAPI service | `ai-service` | `pip install -r requirements.txt` | `uvicorn main:app --host 0.0.0.0 --port "$PORT" --no-access-log` | `/health` |

- Vercel needs `BACKEND_API_URL` as the Express origin the web server can reach. Set it before building so the same-origin rewrite targets the correct environment. The browser only calls `/api`.
- Render Express needs `NODE_ENV=production`, `NODE_VERSION=22` or an exact available Node 22 patch, the Supabase credentials and database settings, `SESSION_SECRET`, `AI_SERVICE_KEY`, `AI_SERVICE_URL`, and `WEB_ORIGIN` set to the canonical Vercel origin. Configure `BACKEND_TRUST_PROXY=1` only after confirming one trusted reverse proxy sits in front of Express. The secure session cookie is host-only and SameSite Lax.
- Render FastAPI needs `PYTHON_VERSION=3.12.14` or another supported 3.12 patch, PostgreSQL credentials, the matching `AI_SERVICE_KEY`, `BACKEND_INTERNAL_URL`, and the OpenAI settings. Use a Render private service/internal host for Python where available. If using a public web service, use HTTPS and keep the shared secret protected.
- Run `npm run db:migrate` once through a trusted release job, Render Shell, or your local backend with the production database variables set. Keep the `data/` directory available when running `npm run db:seed` from the repository checkout. Set both service URLs and run `npm run db:index` while the services are reachable. Prefer running indexing from a trusted environment that can reach Python's private address or use the authenticated admin file upload workflow.
- Verify signed-cookie login on the canonical Vercel URL. If using Vercel project or branch preview domains, add them deliberately via different target environments or `EXTRA_WEB_ORIGIN`. Keep the origin allowlist narrow.
- Choose hosting request timeouts and warm instances for the demo. Original uploads are bounded to 4 MB, and indexing is synchronous with durable state, so a cold provider can still cause an upload or query to time out. If indexing is interrupted, the UI exposes status and retry. A processing attempt becomes reclaimable after three minutes. Hosted platform timeout limits apply.

### Before the pitch

Check Express `/health` (including database connectivity) and FastAPI `/health`. Confirm that all ten sample policies show **Indexed** in the admin portal. Sign in as the student, run the main demonstration query, open at least one citation, confirm eligibility matches the cited policy, save a plan, and reload a completed step. Repeat the PDF upload with `data/sample-notes/operating_system_notes.pdf`. Warm all three services shortly before the session.

## Tests

```powershell
cd backend
npm run lint
npm run typecheck
npm test
npm run build
```

```powershell
cd frontend
npm run lint
npm run typecheck
npm run build
npm run test:browser
```

```powershell
cd ai-service
.\.venv\Scripts\python.exe -m pytest -q
```

See [the test guide](docs/TESTING.md) for test credentials, integration flags, Playwright setup and RAG evaluation commands.

## Limits

Northbridge is fictional and outcomes are preliminary. Current policies and qualified staff determine real outcomes. The assistant can miss wellbeing risks. In immediate danger, use local emergency services, and use Help & Contacts for configured campus support. Scanned PDFs require a text version. This prototype uses local session rate-limit counters and bounded synchronous indexing. Long-running study conversations, appointment booking, clinical assessment, summaries and practice-question generation are outside the implementation. University messages stay in browser memory during portal navigation and clear on reload or sign-out. Personal chats stay in memory while My Sources is open. Uploaded excerpts needed for AI are shared with OpenAI, so avoid unnecessary sensitive material.
