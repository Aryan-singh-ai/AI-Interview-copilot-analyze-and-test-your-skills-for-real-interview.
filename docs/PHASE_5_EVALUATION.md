# Phase 5: evaluation

`npm run evaluate` runs a fixed dataset through the app's own ingestion, retrieval and interview
code, then writes a dated report (`.md` and `.json`) to `evaluation/reports/`.

## Results so far

Three real runs on 28 December 2026 with `gemini-3.5-flash-lite` as interviewer and judge, and
`gemini-embedding-001` for embeddings. The reports are in `evaluation/reports/`.

| | Run 1 | Run 2 | Run 3, after the fixes below |
|---|---|---|---|
| Recall / mean reciprocal rank | 93% / 0.78 | 93% / 0.78 | 93% / 0.78 |
| Passages from another user | 0 | 0 | 0 |
| Model answers with an unsupported claim | 2 of 8 | 1 of 8 | 0 of 8 |
| Questions with an unsupported claim | 0 of 8 | 1 of 8 | 2 of 8 |
| Average score, strong / weak answers | 8.9 / 2.0 | 9.0 / 2.0 | 9.0 / 2.7 |
| Judge accuracy on groundedness examples | 88% of 8 | 100% of 12 | 100% of 12 |

Run 1 is incomplete: the provider's rate limit blocked 4 judge checks. Judge requests now run one at a time.

**Fixed after reading the raw claims**

- After a weak answer, the model answer sometimes gave the candidate experience they never
  mentioned. The prompt now forbids that.
- In run 1 the judge accepted a job requirement as proof of experience. Only quotes from the
  resume or the candidate's own answer count now, and code enforces it.

**What the numbers hide**

- The judge flags some hypothetical questions by mistake. In runs 2 and 3 it flagged "how would you
  design an Airflow DAG" and "imagine you are building", which claim nothing.
- One flagged question is a fair catch: without any documents, the app asked about "one of your past projects".
- The judge sometimes accepts a loosely related quote, and it can leave a claim out.
- Three runs of eight cases are too few to prove a small improvement.

## Run it

1. Set `OPENAI_API_KEY` in `.env`.
2. Optional: set `JUDGE_MODEL` to a different, stronger model than `LLM_MODEL`. A model that
   judges its own output may favour it.
3. Run `npm run evaluate`. ChromaDB does not need to be running.

A run makes about 60 chat requests and 30 embedding requests, which your provider bills. A run
takes 4 to 6 minutes on the free Gemini tier. It uses temporary databases, so your own data is not touched. It exits with an error if any step failed.

## What is measured

| Requirement | Metric | How |
|---|---|---|
| Retrieval relevance | Recall, precision, mean reciprocal rank | 15 questions with hand-labelled passages, no AI judge |
| User isolation | Passages from another user | Three users share one collection; must be 0 |
| Answer relevance | Rating from 1 to 5 | AI judge with a fixed rubric |
| Groundedness | Share of claims about the candidate that are supported | AI judge must quote its evidence; code checks that the quote exists |
| Hallucination | Responses with an unsupported claim, each one listed | Includes topics found only in the job description, where inventing experience is most tempting |
| Latency | Median and 95th percentile | Embedding, vector search, LLM generation and total wait |
| Judge accuracy | Accuracy, precision, recall | 12 groundedness and 6 relevance examples labelled by hand |
| Answer scoring | Average score for strong and weak answers | 8 prepared answers |

General technical statements are not counted as claims, because a resume cannot support them.

## Why not RAGAS

RAGAS is a Python library, and this project has no Python. These metrics follow the same ideas:
recall and precision correspond to its context recall and precision, groundedness to faithfulness
(limited here to claims about the candidate), and answer relevance to response relevancy (rated
directly here instead of through generated questions). The numbers are not comparable with RAGAS scores.

## Rules that keep the report honest

- A metric without data says "Not measured", never 0.
- Failed steps are left out of the averages and listed in the report.
- A run against a local address is headed "NOT A REAL EVALUATION", and Git ignores its files.
- The report records the models, settings, code version and dataset version.

## Files in `evaluation/`

`dataset.ts` (documents, questions, labels), `metrics.ts` (calculations), `judge.ts` (judge prompts),
`run.ts` (the run), `report.ts` (the report). Their tests are in `tests/unit/evaluation.test.ts` and
`tests/integration/evaluation.test.ts`.

## Known limits

- The dataset is small and fictional. Differences of a few points can be chance.
- Latency includes any time spent waiting and retrying after a rate limit.
- LLM output varies between runs, so compare several runs before drawing conclusions.
- PDF extraction is covered by the tests, not here; the evaluation starts from text.
