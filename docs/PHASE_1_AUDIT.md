# Phase 1: Codebase audit and implementation plan

Audited 2026-12-28 from the supplied ZIP (commit `faf0373`). No application code has been changed.

How each claim was established:

- **[ran]**: observed by running the app, or a package, in a scratch copy with a stub LLM and a throwaway database.
- **[read]**: concluded from the source code only.

Not tested: real LLM output, real Gmail delivery, the browser UI and voice, and real resume PDFs. No API key or credentials were available.

---

## 1. Current stack

| Area | What is there |
|---|---|
| Framework | Next.js 16.2.4 (App Router, Turbopack), React 19.2.4, TypeScript 5 (strict) |
| Styling | Tailwind CSS 4 |
| Database | Prisma 5.22 on SQLite; **no migrations folder** |
| LLM | `openai` SDK 6.35, model hardcoded to `openai/gpt-4o-mini` (an OpenRouter-style ID) |
| PDF | `pdf2json` in use; `pdf-parse` 2.4.5 installed but never imported |
| Auth | Custom email OTP through Gmail (`nodemailer`); `@clerk/nextjs` installed but only in comments |
| Voice | `react-speech-recognition` for input, browser `speechSynthesis` for output |
| Tests | None |

Baseline health **[ran]**: clean install passes, typecheck passes, production build passes. ESLint fails with 6 errors and 5 warnings.

## 2. Current architecture

```
/ (OTP login) -> /dashboard -> /interview?role=..&experience=..
                    |                |
                    |                +- POST /api/interview/start     -> Interview row
                    |                +- POST /api/interview/generate  -> LLM (role, years, difficulty only)
                    |                +- POST /api/interview/evaluate  -> LLM -> Response row
                    +- GET  /api/interviews      (history)
                    +- POST /api/resume/analyze  -> pdf2json -> LLM -> returned, never stored
```

Every LLM call is independent. Nothing passes from the resume, or from one question to the next.

## 3. Feature inventory

| Feature | State | Detail |
|---|---|---|
| OTP login | Works, insecure | See S1 to S4 |
| Resume upload and role detection | Works | Only the first 4,000 characters are sent; the result is discarded |
| Role-based questions | Works | |
| Answer scoring | Works | Output is not validated |
| Voice input and output | Implemented | Not tested here; no typed fallback |
| Interview history | Partial | The feedback dialog shows only the first answer |
| "Tailored" resume interview | **Missing** | Only role and years reach the interview, through the URL |
| Adaptive questions (README claim) | **Missing** | The generator never sees earlier questions or answers |
| Performance tracking | **Fake** | Weekly Progress and Skill Weaknesses are hardcoded values |
| Finishing an interview | **Missing** | Nothing ever sets `COMPLETED`; there is no final report |
| Returning to an interview | **Missing** | Reloading starts a new one |
| Sign out | **Broken** | Only navigates to `/`; the cookie stays |
| Job description, RAG, vectors, LangGraph, memory, evaluation, tests | **Missing** | |

## 4. Defects

### Security

| # | Problem | Evidence | Where |
|---|---|---|---|
| S1 | The session cookie is the raw user ID, unsigned. Anyone who has a user's ID is that user. | [ran] A hand-written cookie created an interview | `api/auth/verify-otp/route.ts:46` |
| S2 | The OTP has 4 digits and no attempt limit. | [ran] Guessed in 4.3 s, 3,240 tries, valid session issued | `api/auth/verify-otp/route.ts:23` |
| S3 | The code is stored before the email is sent, so it is usable even if sending fails. It is also printed to the server log with the email address. | [ran] for storage, [read] for logging | `api/auth/send-otp/route.ts:13,46` |
| S4 | `evaluate` has no login or ownership check. Anyone with an interview ID can write to it. | [ran] Wrote to another user's interview with no cookie | `api/interview/evaluate/route.ts:14` |
| S5 | `generate` and `resume/analyze` need no login, so strangers can spend your LLM credit. | [ran] | both routes |
| S6 | No limits on upload size, file type or text length. | [read] | `api/resume/analyze/route.ts` |
| S7 | Resume and answer text is placed inside the system prompt, which invites prompt injection. | [read] | `lib/ai/prompts.ts` |
| S8 | `npm audit` reports 11 vulnerable packages: 1 critical (Next.js), 8 high, 2 moderate. | [ran] | `package.json` |

### Functional

| # | Problem | Evidence |
|---|---|---|
| F1 | LLM output is not validated. A score of 99/10 was saved; an empty reply was saved as a blank answer and counted as 0. The resulting average was 35.3 out of 10. | [ran] |
| F2 | When evaluation fails, the interview page tries to render missing lists and should crash. | [read] `interview/page.tsx:167,322` |
| F3 | When question generation fails, "Tell me about yourself." appears and the error is hidden. | [read] `interview/page.tsx:99` |
| F4 | The role picker starts as "Software Engineer", which is not in the list. The browser shows the first option while a different role is submitted. | [read] `dashboard/page.tsx:11` |
| F5 | Without speech recognition support, an answer cannot be entered at all. | [read] `interview/page.tsx:272` |
| F6 | `pdf2json` returned the lines of a test PDF in reverse order and added page-break markers. `pdf-parse` read the same file correctly. This is one synthetic file; real resumes still need checking. | [ran] |
| F7 | Corrupt or non-PDF files return a generic 500 instead of a useful message. | [ran] |
| F8 | The default base URL is OpenAI, but the model ID is in OpenRouter format. It should only work when `OPENAI_BASE_URL` is set, and no `.env.example` says so. | [read] |
| F9 | The OpenAI client is copied into three routes. | [read] |
| F10 | Prisma logs every query in all environments. | [read] `lib/prisma.ts:8` |

## 5. Dependency compatibility

Checked on this machine: Windows 11 x64, Node 24.15, npm 11.12. Docker is not installed.

| Package | Version | Result |
|---|---|---|
| `@langchain/core` | 1.5.7 | Installs |
| `@langchain/langgraph` | 1.8.2 | [ran] Works |
| `@langchain/langgraph-checkpoint-sqlite` | 1.1.1 | [ran] An interview paused in one process resumed in another |
| `@langchain/openai` | 1.9.1 | Installs; needs Node 22+; brings its own `openai` 7 beside your 6 |
| `@langchain/textsplitters` | 1.0.2 | Installs |
| `chromadb` | 3.5.0 | [ran] Client works; **its `chroma run` command fails here** (below) |
| `vitest` | 5.1.2 | Needs `@types/node` raised from 20 to 24; resolves cleanly after that |
| `zod` | 4.6.7 | Already present indirectly |
| `prisma` | stay on 5.22 | Version 8 is a major migration with no benefit to this work |

Not adding `langchain` or `@langchain/community`: nothing here needs them.

**ChromaDB on Windows.** Chroma needs a separate server process. `npx chroma run` stops with "Unsupported Windows architecture: x64", although the x64 binary is installed. The fault is a missing branch in the package's launcher. A 3-line script that calls the binary directly works: storing, filtering by user, surviving a restart and deleting were all confirmed **[ran]**. Phase 2 will include it as `npm run chroma`. Docker remains the documented alternative.

**Embeddings.** OpenRouter's public model list includes `openai/text-embedding-3-small`, so one key should cover chat and embeddings. This has not been called with a real key.

**RAGAS** is a Python library. Since Python is to be avoided, evaluation will use documented TypeScript metrics.

## 6. Target design

```
upload/paste -> extract -> clean -> chunk -> embed -> ChromaDB (userId, documentId, type, chunkIndex)
                                                         |
start -> [analyze resume?] -> [analyze job?] -> retrieve context -> generate question
                                                    ^                    |
                                                    |             PAUSE: wait for answer
                                                    |                    |
                                                    |              evaluate answer
                                                    |                    |
                                                    |             PAUSE: wait for "next"
                                                    |            /       |        \
                                                    +-- new topic    follow-up    final report -> END
```

| Decision | Reason | Trade-off |
|---|---|---|
| Keep the existing `start`, `generate` and `evaluate` routes; they start or resume the graph | No duplicate routes, and the page flow stays the same | Their request bodies change slightly |
| One Chroma collection; `userId` filter applied inside a single retrieval function | Callers cannot forget it | Isolation relies on that function, so it gets dedicated tests |
| LangGraph checkpoints in their own SQLite file | Prisma would report the checkpointer's tables as schema drift | Two database files to back up |
| Interview ID doubles as the LangGraph thread ID | No extra mapping | |
| Prisma holds product records; checkpoints hold in-progress state | Each fact has one owner | |
| Fix login before storing any resume | Per-user isolation means nothing while S1 stands | Existing sessions must sign in once more |
| Interviews without a resume or job description still work | Preserves the current behaviour | |

### Database changes (first Prisma migration)

- **New `Document`**: owner, type (resume or job description), file name, content hash, status, error, chunk count, embedding model, extracted analysis.
- **`Interview`** gains: resume and job document links, experience, question target, report, completion time.
- **`Response`** gains: topic, follow-up flag, position, source chunks.

Not adding `DocumentChunks` (Chroma holds them), `ConversationMessages` (`Response` rows are the conversation), `InterviewMemory` (derived from `Response` and checkpoints) or `InterviewSessions` (`Interview` already is one). Evaluation results are report files, not user data.

## 7. Files

**Modify**

| File | Change | Phase |
|---|---|---|
| `package.json`, lockfile | Dependencies, scripts, Next.js security update, Node version | 2 |
| `prisma/schema.prisma` | Section 6 | 2 |
| `next.config.ts` | Native packages, if the build needs it | 2 |
| `.gitignore` | Local Chroma and checkpoint data; allow `.env.example` | 2 |
| `src/lib/prisma.ts`, `src/lib/otpStore.ts` | Query logging; attempt limit | 2 |
| `src/app/api/auth/*` (3 routes) | Signed session, OTP limits, no code in logs | 2 |
| `src/app/api/resume/analyze/route.ts` | Login, validation, ingestion | 2 |
| `src/app/api/interviews/route.ts` | Signed session (2), new fields (6) | 2, 6 |
| `src/app/api/interview/{start,generate,evaluate}/route.ts` | Login and ownership (2), graph (3) | 2, 3 |
| `src/lib/ai/prompts.ts` | Context, history, separation of untrusted text | 3 |
| `src/components/ResumeUpload.tsx` | Job description input, processing status | 6 |
| `src/app/dashboard/page.tsx` | Real metrics, continue, report, F4, sign out | 6 |
| `src/app/interview/page.tsx` | Resume session, follow-ups, sources, finish, typed answers, F2, F3 | 6 |
| `README.md` | Rewrite | 7 |

`src/app/page.tsx` changes only if the OTP length does. `layout.tsx`, `globals.css` and `middleware.ts` stay as they are.

**Create**

| File | Purpose | Phase |
|---|---|---|
| `.env.example`, `scripts/chroma.cjs`, `vitest.config.ts` | Setup | 2 |
| `src/lib/auth/session.ts` | Sign and verify the session | 2 |
| `src/lib/config.ts`, `src/lib/ai/models.ts` | Settings; one shared LLM and embedding client | 2 |
| `src/lib/rag/{extract,chunk,vectorStore,ingest,retrieve,context}.ts` | RAG pipeline | 2 |
| `src/app/api/documents/route.ts`, `documents/[id]/route.ts` | Add, list and delete documents | 2 |
| `src/app/api/auth/logout/route.ts` | Real sign out | 2 |
| `src/lib/interview/{state,nodes,routing,graph,schemas}.ts` | LangGraph workflow, validated outputs | 3 |
| `src/lib/interview/{checkpointer,memory}.ts` | Persistence and recall across interviews | 4 |
| `src/app/api/interview/[id]/route.ts`, `[id]/complete/route.ts` | Restore; finish and report | 4 |
| `evaluation/{dataset,metrics,run}.*` | Evaluation framework | 5 |
| `tests/**` | Unit, integration and end-to-end | 2 to 7 |
| `docs/{ARCHITECTURE,API}.md` | Documentation | 7 |

## 8. Roadmap

| Phase | Work | Done when |
|---|---|---|
| **2a. Foundation** | Import the project, baseline commit, security updates, S1 to S6, first migration | The attacks in section 4 are tests, and they fail to get in |
| **2b. RAG** | Extract, chunk, embed, store, retrieve | User A's search never returns user B's text; repeat uploads create no new embeddings; bad files give clear errors |
| **3. LangGraph** | Seven nodes, routing, validated outputs (F1) | Every node and route is tested with stub models |
| **4. Memory** | Checkpoints, restore, topics and strengths carried forward | An interview continues after the server process is killed |
| **5. Evaluation** | Dataset, metrics, report | The report comes from a real run and records model, date and settings |
| **6. Frontend** | Connect the UI, replace fake charts | The 12-step scenario passes in a browser |
| **7. Final** | Full regression, documentation, screenshots | A fresh clone runs by following the README |

**Evaluation metrics (Phase 5).** Retrieval: precision@k, recall@k and MRR against hand-labelled passages. Answer relevance: LLM judge with a fixed rubric. Groundedness and hallucination: split a response into claims and check each against the retrieved text. The judge is first scored on labelled grounded and ungrounded examples, so its own accuracy appears in the report. Latency: median and p95 for each stage.

## 9. Constraints to know about

1. **Hosting.** SQLite files and a local Chroma server need a machine with a persistent disk. This design will not run on Vercel. Vercel would need hosted Postgres, the Postgres checkpointer and Chroma Cloud, which is best decided before the first migration.
2. **API key.** Automated tests use stubs and need no key. Live checks and the Phase 5 report need a real key in `.env`.
3. **Unused packages.** `@clerk/nextjs` is unused, and `pdf2json` will be once F6 is fixed. Removal is proposed, not assumed.
4. **Nodemailer** is fixed only in a newer major version, so that upgrade will be done and tested separately.
5. **Git history.** The ZIP has none. Cloning the original repository would keep it; otherwise Phase 2a starts with a baseline commit.
