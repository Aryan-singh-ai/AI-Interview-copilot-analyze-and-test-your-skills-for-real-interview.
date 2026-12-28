# Architecture

One Next.js application serves the pages and the API. It uses three local stores and one external AI service.

```mermaid
flowchart LR
  B[Browser<br/>React pages, microphone, speech] -->|session cookie| R[API routes<br/>src/app/api]
  R --> A[Login check<br/>src/lib/auth]
  R --> D[Documents and search<br/>src/lib/rag]
  R --> I[Interview workflow<br/>src/lib/interview]
  I --> D
  D --> V[(ChromaDB<br/>passages and vectors)]
  R --> P[(SQLite via Prisma<br/>users, interviews, answers, reports)]
  I --> P
  I --> C[(SQLite checkpoints<br/>unfinished interviews)]
  D --> L[AI provider<br/>embeddings]
  I --> M[AI provider<br/>chat]
```

## Folders

| Folder | Contents |
|---|---|
| `src/app` | Pages and API routes. Routes check the login and the input, then call `src/lib` |
| `src/components` | Resume upload and job description form |
| `src/lib/ai` | The only code that calls the AI provider, and all prompts |
| `src/lib/rag` | Extract, chunk, embed, store and retrieve |
| `src/lib/interview` | The LangGraph workflow, its saved state and memory across interviews |
| `src/lib/auth`, `src/lib/api` | Sessions, errors, input and upload handling |
| `evaluation` | Dataset, metrics, judge and reports |
| `tests` | Unit and integration tests, with a stand-in AI service |

## From upload to question

1. Text is extracted from the PDF. Email addresses and phone numbers are removed.
2. The text is split at its headings, then by size with some overlap.
3. Each chunk is embedded and stored in ChromaDB with its user, document, type and position. Unchanged text is not embedded again.
4. For each question, the workflow picks a topic from the job or the resume, embeds it and retrieves the closest passages belonging to this user and this interview.
5. The passages are numbered and given to the model, which is told to state only candidate facts found there. If nothing was found, the prompt says so.

## The interview

```mermaid
flowchart LR
  Start --> Analyse[Analyse resume and job] --> Retrieve[Retrieve passages] --> Ask[Ask a question]
  Ask --> Wait([Wait for the answer]) --> Evaluate[Evaluate]
  Evaluate -->|vague answer| Follow[Ask a follow-up] --> Wait
  Evaluate -->|more questions| Retrieve
  Evaluate -->|finished| Report[Write the report]
```

This is simplified. [Phase 3](PHASE_3_LANGGRAPH.md) has the exact graph, including skipped questions and interviews without documents. The model writes text and scores. Code decides the next step, chooses the topic and calculates the final score.

## Where data is kept

| Data | Store | Removed when |
|---|---|---|
| Users, interviews, answers, reports | SQLite (`DATABASE_URL`) | Not removed automatically |
| Document details, roles found in the resume | SQLite (`DATABASE_URL`) | The document is deleted |
| Document text, as redacted chunks | ChromaDB (`.chroma/`) | The document is deleted |
| Progress of an unfinished interview | SQLite (`CHECKPOINT_DB_PATH`) | The report is saved |
| Login codes | Server memory | Used, expired or the server restarts |

## Security

- Sessions are signed, HTTP-only cookies that last a week. Changing `SESSION_SECRET` signs everyone out.
- Every document and interview is looked up together with its owner. Another user's ID gives 404.
- Every vector search and deletion is filtered by user inside the vector store module, so callers cannot leave it out.
- Uploads are limited to 5 MB, 50 pages and 100,000 characters.
- Resume, job and answer text is passed to the model as data, separate from the instructions. This makes prompt injection harder, not impossible.
- API keys are read only on the server.

## Main decisions

| Decision | Reason | Cost |
|---|---|---|
| Stay within Next.js, without a Python service | One language and one process, as in the original project | RAGAS is Python-only, so the metrics are custom |
| SQLite and a local ChromaDB | Simple to install and run | One server only |
| Separate file for checkpoints | Prisma would report LangGraph's tables as schema drift | Two files to back up |
| Only references to passages in checkpoints | Deleting a resume also removes its text from unfinished interviews | One extra read when resuming |
| Routing in plain functions | Can be tested without a model | Rules are fixed in code |
