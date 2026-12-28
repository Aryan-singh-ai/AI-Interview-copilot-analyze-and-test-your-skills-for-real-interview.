import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { getAiConfig, getRagConfig } from "@/lib/config";
import { contextText, evaluateAnswer, generateQuestion, retrieveInterviewContext } from "@/lib/interview/nodes";
import { initialState, type InterviewState } from "@/lib/interview/state";
import { prisma } from "@/lib/prisma";
import { chunkDocument } from "@/lib/rag/chunk";
import { prepareText } from "@/lib/rag/extract";
import { ingestDocument } from "@/lib/rag/ingest";
import { retrieveContext } from "@/lib/rag/retrieve";
import { GROUNDEDNESS_EXAMPLES, INTERVIEW_CASES, PROFILES, RELEVANCE_EXAMPLES, RETRIEVAL_CASES } from "./dataset";
import { judgeGroundedness, judgeModel, judgeRelevance, type Sources } from "./judge";
import { scoreRetrieval } from "./metrics";
import type { Results } from "./report";

const JUDGE_CONCURRENCY = 1; // free AI plans allow few requests per minute

async function timed<T>(action: () => Promise<T>): Promise<[T, number]> {
  const start = performance.now();
  const value = await action();
  return [value, performance.now() - start];
}

function describeError(error: unknown): string {
  const { message, cause } = error as Error;
  return cause instanceof Error ? `${message} (${cause.message.split("\n")[0].slice(0, 200)})` : message;
}

function currentCommit(): string {
  try {
    const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain") ? " with uncommitted changes" : "");
  } catch {
    return "unknown";
  }
}

// Runs the dataset through the application's own ingestion, retrieval and interview
// code. Stops if documents cannot be indexed. Any later failure is recorded and
// leaves a gap in the results, never a guessed value.
export async function runEvaluation(log: (message: string) => void = () => {}): Promise<Results> {
  const { baseURL, llmModel, embeddingModel } = getAiConfig();
  const { chunkSize, chunkOverlap, topK } = getRagConfig();
  const host = new URL(baseURL).hostname;
  const dataset = JSON.stringify([PROFILES, RETRIEVAL_CASES, INTERVIEW_CASES, GROUNDEDNESS_EXAMPLES, RELEVANCE_EXAMPLES]);

  const results: Results = {
    meta: {
      date: new Date().toISOString(),
      host,
      standIn: ["localhost", "127.0.0.1", "[::1]"].includes(host),
      llmModel, judgeModel: judgeModel(), embeddingModel, chunkSize, chunkOverlap, topK,
      commit: currentCommit(),
      datasetHash: createHash("sha256").update(dataset).digest("hex").slice(0, 12),
    },
    retrieval: [], generation: [], groundednessExamples: [], relevanceExamples: [],
    latency: { queryEmbedding: [], vectorSearch: [], questionGeneration: [], answerEvaluation: [], nextQuestion: [] },
    failures: [],
  };

  async function attempt<T>(step: string, action: () => Promise<T>): Promise<T | null> {
    try {
      return await action();
    } catch (error) {
      results.failures.push({ step, error: describeError(error) });
      return null;
    }
  }

  log(`Indexing ${PROFILES.length} resumes and ${PROFILES.length} job descriptions`);
  const indexed = new Map<string, { userId: string; resumeId: string; jobId: string; corpus: string[] }>();
  for (const { id, resume, job } of PROFILES) {
    const key = randomUUID();
    const { id: userId } = await prisma.user.create({ data: { clerkId: key, email: `${key}@example.test` } });
    const resumeDocument = await ingestDocument({ userId, type: "RESUME", filename: `${id}-resume`, text: resume });
    const jobDocument = await ingestDocument({ userId, type: "JOB_DESCRIPTION", filename: `${id}-job`, text: job });
    const chunks = await Promise.all([resume, job].map((text) => chunkDocument(prepareText(text), { chunkSize, chunkOverlap })));
    indexed.set(id, { userId, resumeId: resumeDocument.id, jobId: jobDocument.id, corpus: chunks.flat().map((chunk) => chunk.text) });
  }

  // Latency is measured in the two loops below, so their steps run one at a time.
  log(`Retrieval: ${RETRIEVAL_CASES.length} questions`);
  for (const { id, profile, query, evidence } of RETRIEVAL_CASES) {
    await attempt(`${id} retrieval`, async () => {
      const { userId, resumeId, jobId, corpus } = indexed.get(profile)!;
      const { chunks, timings } = await retrieveContext({ userId, query });
      results.latency.queryEmbedding.push(timings.embeddingMs);
      results.latency.vectorSearch.push(timings.retrievalMs);
      results.retrieval.push({
        id, query, retrieved: chunks.length, corpusSize: corpus.length,
        foreignPassages: chunks.filter((chunk) => ![resumeId, jobId].includes(chunk.documentId)).length,
        ...scoreRetrieval(chunks.map((chunk) => chunk.text), corpus, evidence),
      });
    });
  }

  log(`Interview: ${INTERVIEW_CASES.length} questions and evaluations`);
  const toJudge: { result: Results["generation"][number]; answer: string; sources: Sources }[] = [];
  for (const item of INTERVIEW_CASES) {
    await attempt(`${item.id} interview`, async () => {
      const profile = PROFILES.find((entry) => entry.id === item.profile)!;
      const { userId, resumeId, jobId } = indexed.get(profile.id)!;
      const { role, experience } = profile;
      const interview = await prisma.interview.create({ data: { userId, role, interviewType: "Technical", difficulty: "medium" } });
      let state: InterviewState = {
        ...initialState({
          userId, interviewId: interview.id, role, experience, difficulty: "medium", questionTarget: 1,
          resumeDocumentId: item.coverage === "none" ? null : resumeId,
          jobDocumentId: item.coverage === "none" ? null : jobId,
        }),
        jobAnalysis: { summary: "", requirements: [item.topic] }, // makes this the next topic
        focusTopic: item.topic,
      };

      let retrievalMs = 0;
      if (item.coverage !== "none") {
        const [retrieved, ms] = await timed(() => retrieveInterviewContext(state));
        state = { ...state, ...retrieved };
        retrievalMs = ms;
      }
      const [{ currentQuestion }, questionMs] = await timed(() => generateQuestion(state));

      // The answer is graded against the dataset's question, so scores can be compared between runs.
      const asked = { question: item.question, hints: [], topic: item.topic, isFollowUp: false };
      const [{ turns }, evaluationMs] = await timed(() => evaluateAnswer({ ...state, currentQuestion: asked, pendingAnswer: item.answer }));
      const evaluation = turns[0].evaluation!;

      results.latency.questionGeneration.push(questionMs);
      results.latency.answerEvaluation.push(evaluationMs);
      results.latency.nextQuestion.push(retrievalMs + questionMs);
      const result: Results["generation"][number] = {
        id: item.id, topic: item.topic, coverage: item.coverage, answerQuality: item.answerQuality,
        passages: state.context.length, generatedQuestion: currentQuestion.question, askedQuestion: item.question,
        modelAnswer: evaluation.improvedAnswer, score: evaluation.score,
        relevance: null, questionClaims: null, answerClaims: null,
      };
      results.generation.push(result);
      const passages = (type: "RESUME" | "JOB_DESCRIPTION") => contextText({ ...state, context: state.context.filter((passage) => passage.documentType === type) });
      const [candidate, job] = await Promise.all([passages("RESUME"), passages("JOB_DESCRIPTION")]);
      toJudge.push({ result, answer: item.answer, sources: { candidate: candidate ?? "", job: job ?? "" } });
    });
  }

  log(`Judging ${toJudge.length} interviews and ${GROUNDEDNESS_EXAMPLES.length + RELEVANCE_EXAMPLES.length} labelled examples`);
  const jobs: (() => Promise<unknown>)[] = [
    ...toJudge.flatMap(({ result, answer, sources }) => [
      () => attempt(`${result.id} question groundedness`, async () => {
        result.questionClaims = await judgeGroundedness(result.generatedQuestion, sources);
      }),
      () => attempt(`${result.id} model answer groundedness`, async () => {
        // The model answer may repeat what the candidate has just said.
        result.answerClaims = await judgeGroundedness(result.modelAnswer, {
          ...sources, candidate: `${sources.candidate}\n\nCandidate's own answer\n${answer}`.trim(),
        });
      }),
      () => attempt(`${result.id} model answer relevance`, async () => {
        result.relevance = await judgeRelevance(result.askedQuestion, result.modelAnswer);
      }),
    ]),
    ...GROUNDEDNESS_EXAMPLES.map(({ id, sources, response, grounded, why }) => () =>
      attempt(`${id} judge check`, async () => {
        const isJob = (source: string) => source.startsWith("Job description");
        const claims = await judgeGroundedness(response, {
          candidate: sources.filter((source) => !isJob(source)).join("\n\n"),
          job: sources.filter(isJob).join("\n\n"),
        });
        results.groundednessExamples.push({ id, why, grounded, judgedGrounded: claims.every((claim) => claim.supported) });
      })
    ),
    ...RELEVANCE_EXAMPLES.map(({ id, question, answer, relevant }) => () =>
      attempt(`${id} judge check`, async () => {
        const { relevance } = await judgeRelevance(question, answer);
        results.relevanceExamples.push({ id, relevant, relevance });
      })
    ),
  ];
  const workers = Array.from({ length: JUDGE_CONCURRENCY }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  });
  await Promise.all(workers);

  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  results.groundednessExamples.sort(byId);
  results.relevanceExamples.sort(byId);
  return results;
}
