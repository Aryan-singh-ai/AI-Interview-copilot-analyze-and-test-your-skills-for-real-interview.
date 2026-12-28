import type { InterviewCase } from "./dataset";
import type { Relevance } from "./judge";
import { detectionQuality, mean, percentile, type CheckedClaim, type RetrievalScore } from "./metrics";

export type Results = {
  meta: {
    date: string; host: string; standIn: boolean; llmModel: string; judgeModel: string; embeddingModel: string;
    chunkSize: number; chunkOverlap: number; topK: number; commit: string; datasetHash: string;
  };
  retrieval: ({ id: string; query: string; retrieved: number; corpusSize: number; foreignPassages: number } & RetrievalScore)[];
  generation: {
    id: string; topic: string; coverage: InterviewCase["coverage"]; answerQuality: InterviewCase["answerQuality"]; passages: number;
    generatedQuestion: string; askedQuestion: string; modelAnswer: string; score: number;
    relevance: Relevance | null; questionClaims: CheckedClaim[] | null; answerClaims: CheckedClaim[] | null;
  }[];
  groundednessExamples: { id: string; why: string; grounded: boolean; judgedGrounded: boolean }[];
  relevanceExamples: { id: string; relevant: boolean; relevance: number }[];
  latency: Record<"queryEmbedding" | "vectorSearch" | "questionGeneration" | "answerEvaluation" | "nextQuestion", number[]>;
  failures: { step: string; error: string }[];
};

const NONE = "Not measured";
const RELEVANT_FROM = 4; // on the judge's scale of 1 to 5

const decimal = (value: number | null) => (value === null ? NONE : value.toFixed(2));
const percent = (value: number | null) => (value === null ? NONE : `${Math.round(value * 100)}%`);
const share = (part: number, whole: number) => (whole === 0 ? NONE : `${percent(part / whole)} (${part} of ${whole})`);
const cell = (value: string | number) => String(value).replace(/\s+/g, " ").replaceAll("|", "\\|");
const table = (head: string[], rows: (string | number)[][]) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.map(cell).join(" | ")} |`).join("\n");

export function renderReport({ meta, retrieval, generation, groundednessExamples, relevanceExamples, latency, failures }: Results): string {
  const claimSets = generation.flatMap(({ id, topic, coverage, questionClaims, answerClaims }) => [
    ...(questionClaims ? [{ id, topic, coverage, source: "Question", claims: questionClaims }] : []),
    ...(answerClaims ? [{ id, topic, coverage, source: "Model answer", claims: answerClaims }] : []),
  ]);
  const groundedness = (label: string, sets: typeof claimSets) => {
    const claims = sets.flatMap((set) => set.claims);
    const supported = claims.filter((claim) => claim.supported).length;
    const invented = sets.filter((set) => set.claims.some((claim) => !claim.supported)).length;
    // Judged responses that claim nothing are a real result, not a missing one.
    const claimShare = sets.length > 0 && claims.length === 0 ? "No claims made" : share(supported, claims.length);
    return [label, claimShare, share(invented, sets.length)];
  };
  const unsupported = claimSets.flatMap((set) => set.claims.filter((claim) => !claim.supported).map((claim) => ({ ...set, ...claim })));

  const judged = generation.flatMap(({ relevance }) => (relevance ? [relevance.relevance] : []));
  const scores = (quality: "strong" | "weak") => generation.filter((item) => item.answerQuality === quality).map((item) => item.score);
  const judgeRows = [
    ["Finding ungrounded responses", groundednessExamples.map((e) => ({ flagged: !e.judgedGrounded, bad: !e.grounded }))] as const,
    ["Finding irrelevant answers", relevanceExamples.map((e) => ({ flagged: e.relevance < RELEVANT_FROM, bad: !e.relevant }))] as const,
  ].map(([label, examples]) => {
    const { accuracy, precision, recall } = detectionQuality(examples);
    const none = examples.length > 0 && precision === null ? "Nothing flagged" : percent(precision);
    return [label, examples.length, percent(accuracy), none, percent(recall)];
  });
  const mistakes = groundednessExamples.filter((example) => example.grounded !== example.judgedGrounded);

  const milliseconds = (value: number | null) => (value === null ? NONE : `${Math.round(value)} ms`);
  const latencyRow = (label: string, values: number[]) => [label, values.length, milliseconds(percentile(values, 50)), milliseconds(percentile(values, 95))];

  const sections = [
    "# Evaluation report",
    meta.standIn &&
      "> **NOT A REAL EVALUATION.** This run used a local stand-in instead of an AI service. Its numbers only show that the script works.",
    failures.length > 0 && `> **${failures.length} steps failed.** They are left out of the numbers below and listed at the end.`,
    table(["Setting", "Value"], [
      ["Date", meta.date], ["AI service", meta.host], ["Interview model", meta.llmModel],
      ["Judge model", meta.judgeModel + (meta.judgeModel === meta.llmModel ? " (same as the interview model, so it may favour its own output)" : "")],
      ["Embedding model", meta.embeddingModel], ["Chunk size and overlap", `${meta.chunkSize} and ${meta.chunkOverlap} characters`],
      ["Passages retrieved", meta.topK], ["Code version", meta.commit], ["Dataset version", meta.datasetHash],
    ]),
    "The dataset is small and fictional. Use these numbers to compare versions of this app, not as a general score.",

    "## Retrieval relevance",
    "Scored against hand-labelled passages. No AI judge is involved.",
    table(["Metric", "Result", "Meaning"], [
      ["Recall", percent(mean(retrieval.map((r) => r.recall))), "Labelled evidence that was retrieved"],
      ["Mean reciprocal rank", decimal(mean(retrieval.map((r) => r.reciprocalRank))), "1.00 means a relevant passage always came first"],
      ["Relevant passage first", share(retrieval.filter((r) => r.reciprocalRank === 1).length, retrieval.length), "Questions"],
      ["Precision", percent(mean(retrieval.map((r) => r.precision))), "Retrieved passages that are relevant"],
      ["Highest possible precision", percent(mean(retrieval.map((r) => r.bestPrecision))), "Low because most questions have only one relevant passage"],
      ["Passages from another user", retrieval.length > 0 ? retrieval.reduce((sum, r) => sum + r.foreignPassages, 0) : NONE, "Must be 0"],
    ]),
    retrieval.length > 0 && table(["Case", "Question", "Passages searched", "Recall", "First relevant rank"],
      retrieval.map((r) => [r.id, r.query, r.corpusSize, percent(r.recall), r.reciprocalRank > 0 ? Math.round(1 / r.reciprocalRank) : "Not found"])),

    "## Answer relevance",
    `Whether the model answers written by the app address the question. ${RELEVANT_FROM} or 5 counts as relevant.`,
    table(["Metric", "Result"], [
      ["Average rating, 1 to 5", decimal(mean(judged))],
      ["Rated relevant", share(judged.filter((rating) => rating >= RELEVANT_FROM).length, judged.length)],
    ]),

    "## Groundedness and hallucination",
    "Each claim about the candidate must be backed by a quote. The script checks that the quote exists in the sources.",
    table(["Responses", "Claims supported", "Responses with an unsupported claim"], [
      groundedness("All", claimSets),
      groundedness("Questions", claimSets.filter((set) => set.source === "Question")),
      groundedness("Model answers", claimSets.filter((set) => set.source === "Model answer")),
      groundedness("Topic in the resume", claimSets.filter((set) => set.coverage === "covered")),
      groundedness("Topic only in the job description", claimSets.filter((set) => set.coverage === "absent")),
      groundedness("No documents", claimSets.filter((set) => set.coverage === "none")),
    ]),
    unsupported.length > 0 && "### Every unsupported claim",
    unsupported.length > 0 && table(["Case", "Where", "Kind", "Claim", "Judge gave a false quote"],
      unsupported.map((item) => [item.id, item.source, item.kind, item.claim, item.falseQuote ? "Yes" : "No"])),

    "## Can the judge be trusted?",
    "The judge was tested on hand-labelled examples. Read the two sections above in the light of this one.",
    table(["Task", "Examples", "Accuracy", "Precision", "Recall"], judgeRows),
    mistakes.length > 0 && table(["Groundedness mistake", "Correct label", "Judge said", "Example"],
      mistakes.map((e) => [e.id, e.grounded ? "Grounded" : "Ungrounded", e.judgedGrounded ? "Grounded" : "Ungrounded", e.why])),

    "## Answer scoring",
    "Average score the app gave to answers written to be strong or weak.",
    table(["Answers", "Count", "Average score out of 10"], [
      ["Strong", scores("strong").length, decimal(mean(scores("strong")))],
      ["Weak", scores("weak").length, decimal(mean(scores("weak")))],
    ]),

    "## Latency",
    "Measured one request at a time. Generation times include a few milliseconds of local database work.",
    table(["Step", "Samples", "Median", "95th percentile"], [
      latencyRow("Embedding a question", latency.queryEmbedding),
      latencyRow("Vector search", latency.vectorSearch),
      latencyRow("Generating a question (LLM)", latency.questionGeneration),
      latencyRow("Evaluating an answer (LLM)", latency.answerEvaluation),
      latencyRow("Total wait for the next question", latency.nextQuestion),
    ]),

    generation.length > 0 && "## Generated questions",
    generation.length > 0 && table(["Case", "Topic", "Topic found in", "Question"],
      generation.map((g) => [g.id, g.topic, { covered: "Resume", absent: "Job description only", none: "No documents" }[g.coverage], g.generatedQuestion])),

    failures.length > 0 && "## Failed steps",
    failures.length > 0 && table(["Step", "Error"], failures.map((failure) => [failure.step, failure.error])),
  ];
  return sections.filter(Boolean).join("\n\n") + "\n";
}
