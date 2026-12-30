import { describe, expect, test } from "vitest";
import { GROUNDEDNESS_EXAMPLES, INTERVIEW_CASES, PROFILES, RELEVANCE_EXAMPLES, RETRIEVAL_CASES } from "../../evaluation/dataset";
import { checkClaims, detectionQuality, mean, percentile, quoteFound, scoreRetrieval } from "../../evaluation/metrics";
import { renderReport, type Results } from "../../evaluation/report";
import { chunkDocument } from "@/lib/rag/chunk";
import { prepareText } from "@/lib/rag/extract";

describe("retrieval metrics", () => {
  const corpus = ["alpha one", "beta", "gamma", "delta two", "epsilon"];

  test("a relevant passage at rank two", () => {
    expect(scoreRetrieval(["beta", "alpha one", "gamma"], corpus, ["alpha one"])).toEqual({ precision: 1 / 3, bestPrecision: 1 / 3, recall: 1, reciprocalRank: 1 / 2 });
  });
  test("recall counts each piece of evidence", () => {
    expect(scoreRetrieval(["alpha one", "beta"], corpus, ["alpha one", "delta two"])).toEqual({ precision: 1 / 2, bestPrecision: 1, recall: 1 / 2, reciprocalRank: 1 });
  });
  test("nothing relevant or nothing retrieved scores zero", () => {
    expect(scoreRetrieval(["beta"], corpus, ["alpha one"])).toMatchObject({ precision: 0, recall: 0, reciprocalRank: 0 });
    expect(scoreRetrieval([], corpus, ["alpha one"])).toMatchObject({ precision: 0, recall: 0, reciprocalRank: 0 });
  });
  test("evidence split over lines still matches", () => {
    expect(scoreRetrieval(["alpha\n one"], ["alpha\n one"], ["alpha one"]).recall).toBe(1);
  });
});

describe("claim checking", () => {
  const sources = "Resume, Skills\nBuilt a billing service with Redis, at Example Corp.";

  test("quotes must really be in the sources", () => {
    expect(quoteFound("billing service with redis", sources)).toBe(true);
    expect(quoteFound("Built a billing service ... at Example Corp", sources)).toBe(true);
    expect(quoteFound("billing service with Kafka", sources)).toBe(false);
    expect(quoteFound("", sources)).toBe(false);
    expect(quoteFound("...", sources)).toBe(false);
  });

  test("a claim the judge accepts without a real quote is not supported", () => {
    const checked = checkClaims([
      { claim: "Used Redis", kind: "skill", supported: true, quote: "billing service with Redis" },
      { claim: "Used Kafka", kind: "skill", supported: true, quote: "ran Kafka in production" },
      { claim: "Led a team", kind: "experience", supported: false, quote: "" },
    ], sources);
    expect(checked.map((c) => [c.supported, c.falseQuote])).toEqual([[true, false], [false, true], [false, false]]);
  });
});

describe("statistics", () => {
  test("mean and percentiles", () => {
    expect(mean([1, 2, 6])).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 95)).toBe(5);
  });
  test("no data gives no number", () => {
    expect(mean([])).toBeNull();
    expect(percentile([], 50)).toBeNull();
  });
  test("a judge that approves everything has no recall", () => {
    const quality = detectionQuality([{ flagged: false, bad: true }, { flagged: false, bad: false }]);
    expect(quality).toEqual({ accuracy: 0.5, precision: null, recall: 0 });
  });
  test("mixed verdicts", () => {
    const quality = detectionQuality([{ flagged: true, bad: true }, { flagged: true, bad: false }, { flagged: false, bad: true }, { flagged: false, bad: false }]);
    expect(quality).toEqual({ accuracy: 0.5, precision: 0.5, recall: 0.5 });
  });
});

describe("dataset", () => {
  const profile = (id: string) => PROFILES.find((p) => p.id === id)!;

  test("ids are unique and refer to real profiles", () => {
    const ids = [...RETRIEVAL_CASES, ...INTERVIEW_CASES, ...GROUNDEDNESS_EXAMPLES, ...RELEVANCE_EXAMPLES].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of [...RETRIEVAL_CASES, ...INTERVIEW_CASES, ...GROUNDEDNESS_EXAMPLES]) expect(profile(item.profile), item.id).toBeDefined();
  });

  test("every labelled passage exists in the indexed chunks, which outnumber the top 5", async () => {
    for (const { id, resume, job } of PROFILES) {
      const chunks = (await Promise.all([resume, job].map((text) => chunkDocument(prepareText(text), { chunkSize: 1000, chunkOverlap: 150 })))).flat();
      expect(chunks.length, id).toBeGreaterThan(8);
      for (const item of RETRIEVAL_CASES.filter((c) => c.profile === id)) {
        for (const evidence of item.evidence) expect(chunks.some((chunk) => chunk.text.includes(evidence)), `${item.id}: ${evidence}`).toBe(true);
      }
    }
  });

  test("the judge's sources are quoted from the documents", () => {
    for (const { id, profile: owner, sources } of GROUNDEDNESS_EXAMPLES) {
      const text = profile(owner).resume + profile(owner).job;
      for (const source of sources) expect(text, id).toContain(source.split("\n")[1]);
    }
  });

  test("topics marked absent are in the job description only", () => {
    for (const { id, profile: owner, topic, coverage } of INTERVIEW_CASES.filter((c) => c.coverage === "absent")) {
      expect(coverage && profile(owner).job, id).toContain(topic);
      expect(profile(owner).resume, id).not.toContain(topic);
    }
  });

  test("good and bad examples are balanced", () => {
    expect(GROUNDEDNESS_EXAMPLES.filter((e) => e.grounded)).toHaveLength(GROUNDEDNESS_EXAMPLES.length / 2);
    expect(RELEVANCE_EXAMPLES.filter((e) => e.relevant)).toHaveLength(RELEVANCE_EXAMPLES.length / 2);
  });
});

describe("report", () => {
  const empty: Results = {
    meta: { date: "2026-01-01T00:00:00.000Z", host: "openrouter.ai", standIn: false, llmModel: "m", judgeModel: "m", embeddingModel: "e", chunkSize: 1000, chunkOverlap: 150, topK: 5, commit: "abc", datasetHash: "h" },
    retrieval: [], generation: [], groundednessExamples: [], relevanceExamples: [],
    latency: { queryEmbedding: [], vectorSearch: [], questionGeneration: [], answerEvaluation: [], nextQuestion: [] },
    failures: [{ step: "r01", error: "service down" }],
  };

  test("says when something was not measured, instead of showing a number", () => {
    const text = renderReport(empty);
    expect(text.match(/Not measured/g)!.length).toBeGreaterThanOrEqual(5);
    expect(text).not.toMatch(/\d%|NaN|Infinity|undefined|null/);
    expect(text).toContain("service down");
  });

  test("a stand-in run cannot be mistaken for a real one", () => {
    expect(renderReport({ ...empty, meta: { ...empty.meta, standIn: true } })).toMatch(/NOT A REAL EVALUATION/);
    expect(renderReport(empty)).not.toMatch(/NOT A REAL EVALUATION/);
  });
});
