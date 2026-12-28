# Phase 2: Secure login and the RAG pipeline

## What was built

**Login and access (audit items S1 to S6)**

- Sessions are signed (HMAC-SHA256) and expire after a week. The old `user_id` cookie is ignored, so everyone signs in once more.
- Login codes have 6 digits, allow 5 wrong attempts, and are limited to 5 per address per hour. They are saved only after the email is sent and are no longer logged.
- Every AI, interview and document route needs a login. Interviews and documents are checked for ownership.
- Uploads are limited to 5 MB and 50 PDF pages, and request bodies are validated.

**RAG**

```
PDF or pasted text -> extract -> clean and redact -> chunk -> embed -> ChromaDB
                                                                          |
question -> embed -> search (filtered by user) -> numbered passages for the LLM
```

| Step | File | Behaviour |
|---|---|---|
| Extract | `src/lib/rag/extract.ts` | Reads PDFs with `pdf-parse`; clear errors for empty, damaged, locked and scanned files; removes emails and phone numbers |
| Chunk | `src/lib/rag/chunk.ts` | Splits at resume and job description headings, then by size with overlap |
| Embed | `src/lib/ai/models.ts` | LangChain `OpenAIEmbeddings`, batched, with retries |
| Store | `src/lib/rag/vectorStore.ts` | One collection per embedding model; every search and delete includes the user ID |
| Ingest | `src/lib/rag/ingest.ts` | Skips embedding when the text and settings are unchanged; replace and delete |
| Retrieve | `src/lib/rag/retrieve.ts` | Top-K search with scores and timings |
| Context | `src/lib/rag/context.ts` | Numbered passages, or a statement that nothing relevant was found |

"Semantic" chunking here means splitting by document structure. It does not use embeddings to find boundaries.

Interview questions do **not** use this context yet. That is Phase 3.

## API

| Route | Purpose |
|---|---|
| `POST /api/documents` | Form: `type` (`RESUME` or `JOB_DESCRIPTION`) with `file` (PDF) or `text` |
| `GET /api/documents` | List your documents |
| `PUT /api/documents/:id` | Replace the content; form with `file` or `text` |
| `DELETE /api/documents/:id` | Delete the document and its vectors |
| `POST /api/documents/search` | JSON: `query`, optional `documentIds` and `topK` |
| `POST /api/auth/logout` | Sign out |

`POST /api/resume/analyze` keeps its original response, adds `document`, and now also indexes the resume.

## Database

`0_init` describes the original tables. `add_documents` adds one table, `Document`. Resume text is kept only as redacted chunks in ChromaDB.

If you have a database made by the original project, mark the first migration as already applied, once:

```
npx prisma migrate resolve --applied 0_init
npm run db:migrate
```

## Known limits

- Login codes and send limits are held in memory: they reset on restart and support one server process.
- Redaction covers email addresses and phone numbers, not names, postal addresses or profile links.
- ChromaDB has no password. The start script only accepts connections from this computer.
- AI scores are still saved without validation (audit item F1). Phase 3 fixes this.
- `pdf2json` and `@clerk/nextjs` are now unused and can be removed.
