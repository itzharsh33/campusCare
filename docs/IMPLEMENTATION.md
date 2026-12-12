# CampusCare implementation report

CampusCare is implemented in three services. Next.js in `frontend/` renders the student and administrator interfaces. Node.js 22 and Express in `backend/` authenticate requests, manage storage, evaluate eligibility and persist plans. FastAPI in `ai-service/` extracts and chunks documents, calls OpenAI, retrieves evidence from PostgreSQL, and validates citations and roadmap drafts. `data/` contains the fictional demonstration and evaluation corpus. `docs/` contains the pitch, demo and verification materials.

## Delivered

The student portal includes protected sign-in, a dashboard, the category-based support library, original policy access, department contacts, screening questionnaires, a support plan workspace, and private document upload and preview. The eligibility engine reports met conditions, unmet conditions and missing information. The administrator can manage published policies and index state, edit resources and departments, and maintain scheme questions and rules linked to approved policies.

The real OpenAI SDK integration covers concern identification, embeddings, multi-query hybrid RAG, structured replies, citation resolution, a bounded tool call for official screening questions, and roadmap generation. Personal and university retrieval use the same engine with different enforced scope. There is no generated answer fallback when the key is unavailable.

The Prisma migration creates the schema, pgvector extension, full-text index, document ownership constraint, and unique indexing keys. It was applied on the local preview and on a separate test database. The preview was seeded with two fictional students, one administrator, seven departments, twelve resources, ten published policy originals and four eligibility schemes. Three searchable study PDFs are included.

## Configure external services

1. Create the Supabase project and the two private buckets `university-policies` and `student-sources`.
2. Copy each service's `.env.example`. In Express, set the database URLs, Supabase service credentials, `SESSION_SECRET`, `WEB_ORIGIN`, `AI_SERVICE_URL`, and the demo passwords. Set the same `AI_SERVICE_KEY` in Express and FastAPI. In FastAPI, set the PostgreSQL URL, `BACKEND_INTERNAL_URL`, and `OPENAI_API_KEY`. In Next.js, set `BACKEND_API_URL`.
3. Run `npm run db:migrate` and `npm run db:seed` from `backend/`. Start Express with `npm run dev`, FastAPI with `python -m uvicorn main:app --port 8000 --no-access-log` in its virtual environment, and the frontend with `npm run dev` from `frontend/`.
4. Run `npm run db:index` from `backend/` and confirm all ten policy originals are indexed. Sign in with the seeded email and password you configured. Use [DEMO.md](DEMO.md) to run the policy, eligibility and roadmap walkthrough.
5. Configure Vercel, Render and their health checks using [README.md](../README.md). Re-run the browser and live retrieval evaluations against your configured services.

## Verification scope and limits

The private preview uses local PostgreSQL and temporary workspace storage. The production configuration requires Supabase. This environment had no Supabase or OpenAI credentials. Actual Supabase uploads, paid OpenAI calls, provider-generated citations and plans, and external deployment remain unverified. The live evaluation command returned the explicit missing-key configuration error. Real RAG quality and latency metrics remain to be measured.

Database integration tests exercise pgvector, full-text search, scope enforcement, recovery and transactional index updates with test fixture vectors. Plan persistence uses a signed fixture draft. The live application does not serve those fixtures. Scanned PDFs require an extractable text version. Optional summaries, revision notes, and practice-question generation are outside this prototype.

See [TESTING.md](TESTING.md) for the verification commands and results, [ARCHITECTURE.md](../ARCHITECTURE.md) for diagrams and service boundaries, and [PITCH.md](PITCH.md) for the ten-minute presentation.
