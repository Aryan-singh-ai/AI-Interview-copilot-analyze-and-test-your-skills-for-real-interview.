# API reference

All routes start with `/api` and return JSON. Bodies are JSON unless marked **form**, which means `multipart/form-data`.

Errors have the form `{ "error": "message" }`. These statuses can come from any route that applies to them:

| Status | Meaning |
|---|---|
| 400 | The request is missing something or is invalid |
| 401 | Not signed in |
| 404 | Not found, or it belongs to someone else |
| 409 | Does not fit the current state, for example answering twice |
| 413 | The file is larger than 5 MB |
| 422 | The document cannot be read |
| 429 | Too many login codes or attempts |
| 500, 502, 503 | Server, AI service or ChromaDB problem. Sending the request again is safe |

## Login

These four routes work without a session.

| Route | Body | Returns |
|---|---|---|
| `POST /auth/send-otp` | `email` | `success`, `message`. At most 5 codes per address per hour |
| `POST /auth/verify-otp` | `email`, `otp` | `success`, `message`, `user`, and sets the `session` cookie. A code lasts 10 minutes and allows 5 attempts |
| `GET /auth/me` | | `user`, or `user: null` when signed out |
| `POST /auth/logout` | | `success`, and clears the cookie |

Every route below needs the `session` cookie.

## Documents

A `document` has `id`, `type`, `filename`, `status` (`PENDING`, `READY` or `FAILED`), `error`, `chunkCount`, `createdAt` and `updatedAt`.

| Route | Body | Returns |
|---|---|---|
| `POST /resume/analyze` | **form:** `resume` (PDF) | `topRoles`, `experienceYears`, `experienceLevel`, `profileSummary`, `success`, `document`. Also indexes the resume. If only the indexing fails, `document.status` is `FAILED` |
| `GET /documents` | | `documents`, newest first |
| `POST /documents` | **form:** `type` (`RESUME` or `JOB_DESCRIPTION`) with `file` (PDF) or `text` | 201 with `document` |
| `PUT /documents/:id` | **form:** `file` or `text` | `document`, with its content replaced |
| `DELETE /documents/:id` | | `success`. Also deletes its passages |
| `POST /documents/search` | `query` (up to 2,000 characters), optional `documentIds` (up to 50) and `topK` (1 to 50) | `chunks` with scores, most relevant first, and `timings` in milliseconds |

## Interviews

| Route | Body | Returns |
|---|---|---|
| `POST /interview/start` | All optional: `role`, `difficulty`, `experience`, `resumeId`, `jobId` | `interviewId` |
| `POST /interview/generate` | `interviewId`, optional `skip` | The next question or the report, see below |
| `POST /interview/evaluate` | `interviewId`, `answer` (up to 20,000 characters) | `score`, `strengths`, `weaknesses`, `improvedAnswer`, `needsFollowUp` |
| `GET /interview/:id` | | A snapshot for restoring the page. Changes nothing |
| `POST /interview/:id/complete` | | Ends the interview and returns the report |
| `GET /interviews` | | `interviews`, newest first, with `responses`, `report` and `canResume` |

**`generate`** returns one of two shapes:

- `state: "IN_PROGRESS"` with `question`, `hints`, `topic`, `isFollowUp`, `questionNumber` and `sources`.
- `state: "COMPLETED"` with `report`, which has `summary`, `strengths`, `improvements`, `overallScore` (`null` if nothing was answered) and `questionsAnswered`.

While a question is open, calling it again returns the same question, unless `skip` is `true`. After a failure, calling it again retries the failed step.

**A snapshot** has `interviewId`, `role`, `phase`, `turns`, `question`, `pendingAnswer` and `report`.

| `phase` | What to do next |
|---|---|
| `NEEDS_QUESTION` | Call `generate` |
| `AWAITING_ANSWER` | Show `question` and call `evaluate` |
| `EVALUATION_FAILED` | Send `pendingAnswer` to `evaluate` again |
| `AWAITING_NEXT` | Call `generate` |
| `COMPLETED` | Show `report` |

## A typical session

```
POST /api/auth/send-otp        { "email": "you@example.com" }
POST /api/auth/verify-otp      { "email": "you@example.com", "otp": "123456" }
POST /api/resume/analyze       form: resume=cv.pdf
POST /api/documents            form: type=JOB_DESCRIPTION, text=...
POST /api/interview/start      { "role": "Backend Developer", "resumeId": "...", "jobId": "..." }
POST /api/interview/generate   { "interviewId": "..." }
POST /api/interview/evaluate   { "interviewId": "...", "answer": "..." }
POST /api/interview/generate   { "interviewId": "..." }    repeat until state is COMPLETED
```
