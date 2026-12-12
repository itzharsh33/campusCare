# CampusCare demo checkpoint

Created before the fresh Supabase setup for the prototype demonstration.

## Current intended demo

The prototype uses fictional Northbridge University data and demonstrates:

- Student and administrator sign-in.
- Financial, academic, wellbeing, accommodation, accessibility, and social resources.
- Policy-grounded AI answers with citations.
- Preliminary eligibility checks.
- Saved support plans and step completion.
- Private student-source uploads and questions.
- Direct urgent-safety handling.

## Seeded demo data expected from `backend/npm run db:seed`

- 3 accounts: 2 students and 1 administrator.
- 7 departments.
- 14 support resources, including wellbeing self-care and resit/back-exam support.
- 12 university policy documents.
- 4 eligibility schemes.

## Changes made before this checkpoint

- Added a guarded general-guidance path for ordinary low-risk questions such as focus exercises. These answers do not claim university policy or invent campus contacts.
- Added `data/university-policies/wellbeing_self_care_guide.txt` with focus practices, wellbeing check-ins, counselling routing, and immediate-safety guidance.
- Added the matching wellbeing resource and policy entry to `data/catalog.json`.
- Added `data/university-policies/resit_back_exam_policy.txt` with fictional resit, supplementary, and back-exam guidance.
- Added the matching `Resit & Back Examination Support` resource to `data/catalog.json`.
- Broadened general guidance so ordinary study-struggle questions can be answered without requiring university citations, while back/resit questions remain policy-grounded.
- Created the two private Supabase Storage buckets required by the application: `university-policies` and `student-sources`.
- Seeded and indexed the policy corpus successfully in the working Supabase database.

## Fresh-start sequence

1. Create a new Supabase project.
2. Fill `backend/.env`, `ai-service/.env`, and `frontend/.env` from their example files.
3. Create private Storage buckets named `university-policies` and `student-sources`.
4. Run `npx prisma generate` from `backend`.
5. Run `npm run db:migrate` from `backend`.
6. Run `npm run db:seed` from `backend`.
7. Start the AI service on port 8000.
8. Run `npm run db:index` from `backend`.
9. Start the backend on port 4000 and frontend on port 3000.

## Verification snapshot

The services were last verified at:

- Frontend: `http://localhost:3000` returned HTTP 200.
- Backend: `http://localhost:4000/health` returned HTTP 200.
- AI service: `http://localhost:8000/health` returned HTTP 200.
- A student login and assistant query returned HTTP 200 with policy citations.
- `I am struggling with my studies` returned general guidance without citations.
- `I got a back in one subject` returned policy-grounded guidance with citations and a resource.

## Important safety note

This file contains no passwords, API keys, or database URLs. The local `.env` files must remain uncommitted. The current folder was not a Git repository when this checkpoint was created, so this note is a human-readable checkpoint rather than a Git commit.
