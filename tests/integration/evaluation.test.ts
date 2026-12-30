import { afterEach, beforeEach, expect, test, vi } from "vitest";
import "../helpers/app";
import { GROUNDEDNESS_EXAMPLES, INTERVIEW_CASES, RELEVANCE_EXAMPLES, RETRIEVAL_CASES } from "../../evaluation/dataset";
import { renderReport } from "../../evaluation/report";
import { judgeGroundedness } from "../../evaluation/judge";
import { runEvaluation } from "../../evaluation/run";

beforeEach(() => { vi.stubEnv("AI_MAX_RETRIES", "0"); });
afterEach(() => vi.unstubAllEnvs());

test("measures every case through the real pipeline", { timeout: 60_000 }, async () => {
  const results = await runEvaluation();
  expect(results.failures).toEqual([]);
  expect(results.meta.standIn).toBe(true);

  expect(results.retrieval).toHaveLength(RETRIEVAL_CASES.length);
  expect(results.retrieval.every((r) => r.retrieved === 5 && r.foreignPassages === 0)).toBe(true);
  expect(results.retrieval.some((r) => r.reciprocalRank > 0)).toBe(true);

  expect(results.generation).toHaveLength(INTERVIEW_CASES.length);
  expect(results.generation.find((g) => g.coverage === "none")!.passages).toBe(0);
  expect(results.generation.every((g) => g.relevance !== null && g.questionClaims !== null && g.answerClaims !== null)).toBe(true);
  // The stand-in LLM's model answer is not in any document, so it must be caught.
  expect(results.generation.every((g) => g.answerClaims!.some((c) => !c.supported))).toBe(true);

  expect(results.groundednessExamples).toHaveLength(GROUNDEDNESS_EXAMPLES.length);
  expect(results.relevanceExamples).toHaveLength(RELEVANCE_EXAMPLES.length);
  expect(results.latency.queryEmbedding).toHaveLength(RETRIEVAL_CASES.length);
  expect(results.latency.nextQuestion.every((ms) => ms > 0)).toBe(true);
  expect(renderReport(results)).not.toMatch(/NaN|undefined/);
});

test("a broken judge is reported and leaves its measurements empty", { timeout: 60_000 }, async () => {
  vi.stubEnv("JUDGE_MODEL", "broken/model");
  const results = await runEvaluation();
  expect(results.retrieval).toHaveLength(RETRIEVAL_CASES.length);
  expect(results.generation.every((g) => g.relevance === null && g.answerClaims === null)).toBe(true);
  expect(results.groundednessExamples).toEqual([]);
  expect(results.failures.length).toBe(INTERVIEW_CASES.length * 3 + GROUNDEDNESS_EXAMPLES.length + RELEVANCE_EXAMPLES.length);
  expect(renderReport(results)).toContain("Not measured");
});

test("a job description never proves anything about the candidate", async () => {
  const sources = { candidate: "Resume, Skills\nUsed Redis at work.", job: "Job description, Requirements\nUsed Kafka at work." };
  const claims = await judgeGroundedness("Used Redis at work. Used Kafka at work.", sources);
  expect(claims.map((claim) => claim.supported)).toEqual([true, false]);
});
