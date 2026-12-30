# InterviewPilot AI: AI Interview Copilot

InterviewPilot AI reads your resume and a job description, then runs a spoken mock interview about them. It scores each answer, asks a follow-up when an answer is vague, and ends with a report.

![An interview question based on the resume and the job description](docs/screenshots/question.jpg)

## Features

- **Resume analysis:** upload a PDF and get three suggested roles.
- **Retrieval-augmented generation (RAG):** questions and feedback use passages from your resume and the job description, found by semantic search in ChromaDB.
- **Interview workflow:** a LangGraph graph decides when to retrieve, ask, evaluate, follow up or finish.
- **Persistent memory:** an interview survives a closed tab or a server restart. Later interviews start with your weak topics and avoid repeating questions.
- **Voice:** questions are read aloud, and you answer by microphone.
- **Progress:** the dashboard shows past reports, daily scores and weak topics.
- **Evaluation framework:** measures retrieval, relevance, groundedness, invented claims and latency.

| Follow-up and evaluation | Final report |
|---|---|
| ![A follow-up question with its evaluation](docs/screenshots/follow-up.jpg) | ![The final report](docs/screenshots/report.jpg) |

The screenshots show a real interview with `gemini-3.5-flash-lite`. The candidate and the company are fictional.

## Technology

Next.js 16, React 19, TypeScript, Tailwind CSS, Prisma with SQLite, LangChain.js, LangGraph.js, ChromaDB and Vitest. The AI service can be any provider with an OpenAI-compatible API that offers chat and embeddings.

## Installation

You need [Node.js](https://nodejs.org) 22.12 or newer and an API key from OpenRouter, OpenAI or Google Gemini. ChromaDB is installed with the other packages.

1. Install the packages:

   ```
   npm install
   ```

2. Create your settings file by copying `.env.example` to `.env`:

   ```
   node -e "require('fs').copyFileSync('.env.example', '.env', 1)"
   ```

   This stops with an error if you already have a `.env`, so it cannot overwrite your keys.

3. Generate a session secret, and paste the result into `.env` as `SESSION_SECRET`:

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. In `.env`, set `OPENAI_API_KEY` and the three lines for your provider:

   | | `OPENAI_BASE_URL` | `LLM_MODEL` | `EMBEDDING_MODEL` |
   |---|---|---|---|
   | OpenRouter (default) | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | `openai/text-embedding-3-small` |
   | OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | `text-embedding-3-small` |
   | Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.5-flash-lite` | `gemini-embedding-001` |

   Only Gemini has been tested with real requests. Google may use content sent through its free tier to improve its products, so think before uploading a real resume there.

5. Choose how login codes arrive. For local use, set `OTP_DEV_LOG="true"` to print them in the terminal that runs the app. To send real emails, set `GMAIL_USER` and `GMAIL_APP_PASSWORD` instead.

6. Create the database:

   ```
   npm run db:migrate
   ```

## Running the app

Start ChromaDB in one terminal and leave it running:

```
npm run chroma
```

Start the app in a second terminal:

```
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), enter your email address and sign in with the code. Add a job description if you have one, upload a resume, and pick a role. Speech recognition depends on the browser; Chrome and Edge support it.

For a production build, use `npm run build` and then `npm run start`. Production never prints login codes, so it needs the Gmail settings.

## Settings

All settings live in `.env`, which Git ignores. Only the server reads them.

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | SQLite file, relative to `prisma/` |
| `SESSION_SECRET` | Yes | Signs login sessions; at least 32 characters |
| `OPENAI_API_KEY` | Yes | Key for the AI provider, whichever you use |
| `OPENAI_BASE_URL`, `LLM_MODEL`, `EMBEDDING_MODEL` | Yes | Provider address and models |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | For emailed codes | A Gmail address and an app password, not the normal password |
| `OTP_DEV_LOG` | No | `true` prints login codes in development |
| `CHROMA_URL` | No | Default `http://127.0.0.1:8000`; `npm run chroma` uses its port |
| `CHROMA_DATA_PATH` | No | Where ChromaDB keeps its data; default `./.chroma` |
| `CHECKPOINT_DB_PATH` | No | Progress of unfinished interviews; default `./prisma/checkpoints.db` |
| `INTERVIEW_QUESTIONS` | No | Main questions per interview, 1 to 20; default 5. Follow-ups are extra |
| `RAG_CHUNK_SIZE`, `RAG_CHUNK_OVERLAP`, `RAG_TOP_K` | No | Search tuning; defaults 1000 and 150 characters, 5 results |
| `AI_MAX_RETRIES` | No | Retries when the AI service is busy, 0 to 10; default 3 |
| `JUDGE_MODEL` | No | A different model to judge the evaluation; default `LLM_MODEL` |

If you change `EMBEDDING_MODEL` or the chunk settings, upload your documents again.

## Testing

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests. No API key needed: they use a stand-in AI service and start their own temporary ChromaDB |
| `npm run typecheck` | Checks the types |
| `npm run lint` | Checks the code style |
| `npm run evaluate` | Measures answer quality with the real AI service. Needs your key and may cost money |

`tests/integration/journey.test.ts` follows one candidate from resume upload through a restart to the final report.

### Evaluation results

The latest of three runs on 28 December 2026, with `gemini-3.5-flash-lite` on eight fictional cases:

| Measure | Result |
|---|---|
| Relevant evidence found (recall) | 93% |
| Passages leaked between users | 0 |
| Suggested answers with an invented claim | 0 of 8 (earlier runs: 2 and 1) |
| Questions flagged for an unsupported claim | 2 of 8, one of them a mistake by the judge |
| Average score for strong and weak answers | 9.0 and 2.7 out of 10 |

Eight cases are too few for firm conclusions, and the same model wrote and judged the answers. See [the full review](docs/PHASE_5_EVALUATION.md) and the [saved reports](evaluation/reports/).

## Documentation

- [Architecture](docs/ARCHITECTURE.md): the parts, the data flow and the main decisions
- [API reference](docs/API.md): every route
- Design notes for each stage: [audit](docs/PHASE_1_AUDIT.md), [RAG](docs/PHASE_2_RAG.md), [workflow](docs/PHASE_3_LANGGRAPH.md), [memory](docs/PHASE_4_MEMORY.md), [evaluation](docs/PHASE_5_EVALUATION.md), [frontend](docs/PHASE_6_FRONTEND.md), [final testing](docs/PHASE_7_FINAL.md)

## Troubleshooting

| Problem | What to do |
|---|---|
| Document upload or search fails | Check that `npm run chroma` is still running |
| "This file is not a PDF", or no text is found | Scanned PDFs have no text. Export the resume as a text PDF, or paste the job description |
| No login code | Check the terminal that runs `npm run dev` with `OTP_DEV_LOG="true"`, or check the Gmail settings |
| Questions fail or are slow | The provider may be limiting requests or be out of credit. The terminal shows its message |
| The microphone does nothing | Use Chrome or Edge, and allow the microphone |

## Limits

- **Designed for one server on one computer.** Login codes and request locks are held in memory, SQLite is a local file, and ChromaDB has no password. Serverless hosts such as Vercel would need a hosted database, a hosted vector store and shared storage for login codes.
- **AI scores are guidance,** not a reliable measure of a candidate.
- **Personal data:** email addresses and phone numbers are removed from documents before they are sent to the AI service. Names and other details are not.
