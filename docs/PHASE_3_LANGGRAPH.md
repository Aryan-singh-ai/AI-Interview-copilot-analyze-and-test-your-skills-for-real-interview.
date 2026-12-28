# Phase 3: LangGraph interview workflow

An interview is now one stateful LangGraph graph instead of separate LLM calls. The
existing routes start and resume that graph.

## The graph

```mermaid
flowchart TD
  START --> S{Documents to analyse?}
  S -->|resume| analyzeResume --> retrieveContext
  S -->|job description| analyzeJob --> retrieveContext
  S -->|already analysed| retrieveContext
  S -->|no documents| generateQuestion
  retrieveContext --> generateQuestion --> awaitAnswer
  generateFollowUp --> awaitAnswer
  awaitAnswer -->|answered| evaluateAnswer --> awaitNext
  awaitAnswer -->|skipped| N{What next?}
  awaitNext --> N
  N -->|vague answer, no follow-up yet| generateFollowUp
  N -->|question target reached| generateFeedback --> END
  N -->|documents| retrieveContext
  N -->|no documents| generateQuestion
```

`awaitAnswer` and `awaitNext` pause the graph with `interrupt()` until the candidate acts.

| File in `src/lib/interview/` | Contents |
|---|---|
| `state.ts` | The shared state |
| `schemas.ts` | What the LLM must return at each step |
| `routing.ts` | Every conditional edge and the choice of topic, as plain functions |
| `nodes.ts` | The seven working nodes |
| `graph.ts` | Nodes, edges and the checkpointer |
| `service.ts` | What the routes call: `nextStep` and `submitAnswer` |

## Rules

- **Topics** alternate between job requirements and resume projects or skills, without repeats.
- **Follow-ups:** at most one per question. They do not count towards `INTERVIEW_QUESTIONS` (default 5).
- **Grounding:** prompts tell the LLM to state only candidate facts found in the retrieved
  passages. Whether it obeys is measured in Phase 5.
- **Untrusted text** (resume, job description, answers) goes in a separate message inside XML tags
  that the text itself cannot close. This makes prompt injection harder, not impossible.
- **LLM output** is validated. An invalid reply is requested once more, then the route returns 502
  and nothing is saved. The final score is calculated in code.
- **Failures:** the graph stops at the failed step, and the next request retries it.

## API

| Route | Body | Returns |
|---|---|---|
| `POST /api/interview/start` | `role`, `difficulty`, `experience`, `resumeId`, `jobId`, all optional | `interviewId` |
| `POST /api/interview/generate` | `interviewId`, `skip` (optional) | `state: "IN_PROGRESS"` with the question and its sources, or `state: "COMPLETED"` with the report |
| `POST /api/interview/evaluate` | `interviewId`, `answer` | score, strengths, weaknesses, improved answer |

`generate` and `evaluate` now require `interviewId`. The server remembers the question, so the
browser no longer sends it. Calling `generate` again without `skip` returns the open question.
Both return 409 when the request does not fit the current step.

## Known limits

- **A restart ends interviews in progress.** Checkpoints are in memory until Phase 4. Saved answers
  and reports are kept. An interview with saved answers then returns 409 with an explanation.
- **Job descriptions have no input on the page yet.** The API accepts them; the form is Phase 6.
- The double-click lock works within one server process, which matches the local setup.
- Not tested with a real LLM: question quality, and how often it asks for a follow-up.
