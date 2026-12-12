# CampusCare architecture

```mermaid
flowchart LR
    U[Student or administrator] --> Web[Next.js web app]
    Web -->|Same-origin API rewrite| Api[Express]
    Api -->|Prisma, sessions and business data| PG[(Supabase PostgreSQL)]
    Api -->|Service key and object paths| Files[(Private Supabase buckets)]
    Api -->|Shared service secret and authorised scope| AI[FastAPI]
    AI -->|Scoped search, chunks and embeddings| PG
    AI -->|OpenAI SDK| OAI[OpenAI API]
    AI -->|Service secret and indexing attempt| Api
```

## Authentication and authorisation

Express verifies bcrypt hashes at login. A random session token travels in a host-only, HTTP-only, SameSite Lax cookie with Secure in production. The database stores a keyed hash and a 12-hour expiry. Express checks the session and role on each request. Next.js checks the session server-side before rendering a protected portal route. Cross-origin writes fail the Origin and custom-header checks. Login and AI actions have separate rate limits.

Students and administrators use distinct navigation and role-restricted endpoints. Student documents, file previews, queries and saved plans are checked against the authenticated owner. Administrators manage university policies without access to personal sources. Deployment enables RLS on application tables without granting public Data API access.

## Ingestion and indexing

```mermaid
stateDiagram-v2
    [*] --> PENDING: Validated object saved
    PENDING --> PROCESSING: Claim attempt
    PROCESSING --> COMPLETED: Commit new chunks and status
    PROCESSING --> FAILED: Record recoverable failure
    PROCESSING --> PROCESSING: Reclaim expired attempt
    FAILED --> PROCESSING: Retry
```

Express checks file size, type signatures and ownership. It assigns the object path and uploads to a private bucket. Python only downloads by a server-generated document ID from the fixed internal Express origin. Express checks the claimed indexing attempt token. Python verifies the SHA-256 content hash, then extracts PDF pages with PyMuPDF, DOCX paragraphs and tables with python-docx, or UTF-8 TXT sections. No OCR is performed.

Chunking preserves PDF pages and detectable text headings, groups paragraphs within the available token budget and splits long text with bounded overlap. The default is 500 tokens with 75 tokens of overlap. A bundled, checksum-verified cl100k tokenizer works offline. OpenAI embeddings are batched and checked for length and numeric validity. The service replaces chunks and marks completion in the same transaction. Failed or stale attempts cannot replace another attempt's data. Deletion hides the source immediately, removes the object, then cascades to chunks. If storage deletion fails, the hidden record remains retryable.

## Hybrid RAG

FastAPI confirms the scope received from Express against the database. The university path searches only completed and published university documents. The personal path requires both the student's session-derived owner ID and the explicitly selected document IDs. Keyword and vector queries use the same conditions. PostgreSQL uses cosine distance with pgvector and an indexed `tsvector` expression with `websearch_to_tsquery`. Candidate lists are fused with reciprocal rank fusion, deduplicated and bounded by token budget. At this corpus size, the scoped vector path uses an exact cosine scan.

For university requests, structured concern extraction and optional student corrections drive separate retrieval queries. One bounded, read-only OpenAI tool call can retrieve official screening questions from Express for an evidence-linked eligibility scheme. The model has no write tool, external URL tool, or arbitrary query interface. Express independently evaluates submitted questionnaire answers.

The answer model sees untrusted excerpt text and a bounded history. It returns a structured answer and retrieved source IDs. The service resolves each source ID to the actual document and excerpt. If there is no validated supporting citation, it returns an evidence-limited response. The UI renders plain text and opens source previews through the authenticated gateway. Prompt rules prohibit diagnosis and require urgent human assistance when applicable. A simple high-risk phrase path in Express works even without model access.

## Eligibility and roadmaps

Eligibility is deterministic. Questions are typed as boolean, numeric, or multiple choice. Approved rules support equality, inequality, membership and numeric thresholds. Missing answers and evidence are surfaced separately from unmet conditions. A policy's ID and content hash anchor scheme activation. A deactivated or removed policy prevents the scheme from being presented as current.

Python drafts roadmaps from published resources and their cited policy chunks. Express checks resource IDs and policy associations against active records. A short-lived, signed, user-bound draft is saved only after confirmation. Retrying the same draft ID is idempotent. Plans are private to students and each step update checks both the student and the parent plan. Progress and deletion are persisted by Express. No student application or campus contact is sent automatically.

## Data ownership

Prisma is the only migration authority. Python writes document chunks and indexing state using parameterised SQL against that schema. PostgreSQL enforces collection/owner invariants, relationships, and indexing constraints. The preview uses isolated local PostgreSQL and short-term workspace object storage. The deployment configuration requires private Supabase Storage and rejects the preview adapter in production.
