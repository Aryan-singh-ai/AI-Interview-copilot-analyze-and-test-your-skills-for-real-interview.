# Phase 4: persistent memory

An interview survives a closed tab, a refresh or a server crash, and later interviews learn
from earlier ones.

## Two kinds of memory

| | Within one interview | Across a user's interviews |
|---|---|---|
| **Remembers** | Questions, answers, scores, topics, the current step | Strong topics, topics that need work, the last 20 main questions |
| **Stored in** | LangGraph checkpoints in `CHECKPOINT_DB_PATH` (default `prisma/checkpoints.db`) | Nothing extra: worked out from saved `Response` rows |
| **Keyed by** | Interview ID, which is the LangGraph thread ID | User ID |
| **Code** | `checkpointer.ts`, `service.ts` | `memory.ts` |

Checkpoints have their own file because Prisma would report LangGraph's tables as schema drift.
Each step is written to disk before the next begins (`durability: "sync"`).

**How earlier interviews are used:** a topic's latest score decides. Below 6 it needs work and is
asked first; 8 or more is strong and is asked last. Earlier questions are given to the LLM so that
it does not repeat them. Topics are matched by name, ignoring case, so "Postgres" and "PostgreSQL"
count as different.

## Privacy and isolation

- Every route checks that the interview belongs to the signed-in user, and returns 404 if not.
- Checkpoints hold references to resume passages, not their text. The text stays in ChromaDB,
  so deleting a resume removes it. Topic lists, questions and answers based on it remain.
- Earlier answers are never passed to a new interview, only topics and questions.
- Checkpoints are deleted when the report is saved. Those of abandoned interviews stay on disk.

## API

| Route | Purpose |
|---|---|
| `GET /api/interview/[id]` | The conversation and current phase. Changes nothing. |
| `POST /api/interview/[id]/complete` | Ends the interview now and returns the report on what was answered |
| `GET /api/interviews` | Now includes `canResume` |

Phases: `NEEDS_QUESTION`, `AWAITING_ANSWER`, `EVALUATION_FAILED` (also after a crash during
evaluation; the answer is kept), `AWAITING_NEXT`, `COMPLETED`.

## Known limits

- Interviews begun before this phase have no checkpoint and cannot be resumed.
- Skipped questions are not remembered by later interviews.
- The timer restarts from zero when an interview is resumed.
- Back up `checkpoints.db` together with its `-wal` file, or stop the app first.
