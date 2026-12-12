# Verification and evaluation

## Automated checks

- Backend unit tests cover typed rules, missing evidence, invalid answers, file signatures, roadmap response validation and the urgent human-support path.
- Backend REST integration checks cover login, logout, expiry, origin checks, role gates, source preview and deletion permissions, plan ownership and persisted progress, resource changes and policy publication. These tests expect a seeded disposable database and a running Express and FastAPI pair. The plan-save scenario uses a signed fixture draft to exercise the real persistence API.
- Python checks use the actual PDF, DOCX and TXT extractors and tokenizer. They cover chunk overlap, embedding dimensions, reciprocal rank fusion, citation validity, missing evidence and privacy redaction. PostgreSQL tests exercise atomic indexing and failure recovery, cosine and full-text queries, and scope filters. Test-only deterministic vectors are used for these database cases.
- Playwright navigates the built portal through login, dashboard, category browsing, eligibility, original policy access, urgent guidance, a personal PDF upload and deletion, admin policy browsing and questionnaire preview. It checks for horizontal overflow at the tested viewport widths.

## Running the database-backed suites

Create a disposable PostgreSQL database with pgvector, apply the Prisma migrations, seed it, and start Express and FastAPI against that database. Use disposable private Supabase buckets or a developer-owned scratch directory with the preview adapter. Never run the fixture tests against a live campus database.

Set the three demo account passwords for the running backend and test shell. The seed command sets the accounts. Use `EXTRA_WEB_ORIGIN` to allow the chosen local frontend origin if it differs from `WEB_ORIGIN`. Enable `COOKIE_SECURE=1` to test production cookie flags on localhost or HTTPS.

```powershell
cd backend
$env:RUN_API_INTEGRATION = '1'
$env:TEST_API_URL = 'http://127.0.0.1:4000'
$env:TEST_WEB_ORIGIN = 'http://localhost:3000'
npm test
```

Set the test database URL in the Python shell or in its test `.env` before running:

```powershell
cd ai-service
$env:RUN_DB_INTEGRATION = '1'
.\.venv\Scripts\python.exe -m pytest -q
```

## Running the browser suite

From `frontend/`, install Chromium with `npx playwright install chromium`. Set the demo student and admin passwords in the test shell to match the seeded credentials. On a managed environment with a system Chromium, `CHROMIUM_PATH` can point to that executable. `TEST_SCREENSHOTS` can point to a directory for captures.

```powershell
$env:TEST_WEB_URL = 'http://localhost:3000'
npm run test:browser
```

Set `TEST_WITHOUT_OPENAI=1` only when explicitly testing the missing-key configuration. The authenticated private Cloud preview alone has one-click demo sign-in buttons, which can be exercised with `PREVIEW_TEST=1`. Upload/indexing with a real key requires additional time and provider access. Run the live student scenario in [DEMO.md](DEMO.md) to verify model output and citations.

## Live retrieval evaluation

After indexing all ten published policies with the real OpenAI key, run:

```powershell
cd ai-service
.\.venv\Scripts\python.exe evaluate.py --answers
```

The evaluation compares vector-only and hybrid retrieval on 14 supported questions and checks unsupported behaviour on two more. It prints hit counts, median request latency and the fraction of citations that point to expected policy documents. Inspect the relevance of individual excerpts and the clarity of the proposed next action during a live review. Automatic document matching does not measure semantic citation correctness or user understanding.

## Observed results

| Check | Result |
| --- | --- |
| Next.js and Express production builds | Passed on Node.js 22.24.0 |
| Frontend and backend TypeScript checks and ESLint | Passed |
| Express unit and live REST integration tests | 9 passed |
| Python unit and PostgreSQL integration tests | 18 passed |
| Chromium Playwright journeys | 3 passed |
| Prisma migration | Applied and up to date on local preview PostgreSQL |
| Dashboard layout | Inspected at 390 px, 768 px and 1440 px with no horizontal overflow |
| Desktop workflows | Inspected sign-in, eligibility result and admin policy table captures |
| Live OpenAI and Supabase | Credentials unavailable. The live evaluation returned `AI_CONFIGURATION`. |

Playwright also verified that submitting the dashboard field opens the assistant and that missing OpenAI configuration produces a recoverable message. Live model answers and cloud storage access remain to be verified with the user's credentials.

To exercise sign-in in a cross-site preview frame, set `PREVIEW_PARTITIONED_SESSION=1` and `COOKIE_SECURE=1` in the private preview backend. Run the browser suite with `PREVIEW_TEST=1` and `TEST_EMBEDDED_PREVIEW=1`. The embedded test uses localhost for CampusCare and 127.0.0.1 for a local page that embeds it.
