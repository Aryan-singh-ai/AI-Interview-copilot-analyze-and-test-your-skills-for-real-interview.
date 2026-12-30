import { Command } from "@langchain/langgraph";
import type { Interview } from "@prisma/client";
import { ApiError } from "@/lib/api/errors";
import { getInterviewConfig } from "@/lib/config";
import { prisma } from "@/lib/prisma";
import { getCheckpointer } from "./checkpointer";
import { applyAnswer, getInterviewGraph } from "./graph";
import { recallCandidate } from "./memory";
import type { Evaluation, Report } from "./schemas";
import { initialState, type InterviewState } from "./state";

type OpenQuestion = {
  question: string;
  hints: string[];
  topic: string;
  isFollowUp: boolean;
  questionNumber: number;
  sources: { number: number; documentType: string; filename: string; section: string; score: number }[];
};

type Completed = { state: "COMPLETED"; report: Report };

export type InterviewStep = ({ state: "IN_PROGRESS" } & OpenQuestion) | Completed;

export type InterviewSnapshot = {
  interviewId: string;
  role: string;
  phase: "NEEDS_QUESTION" | "AWAITING_ANSWER" | "EVALUATION_FAILED" | "AWAITING_NEXT" | "COMPLETED";
  turns: { question: string; isFollowUp: boolean; answer: string | null; evaluation: Omit<Evaluation, "needsFollowUp"> | null }[];
  question: OpenQuestion | null;
  pendingAnswer: string | null;
  report: Report | null;
};

// Stops a double click from advancing one interview twice. Holds for a single server process.
const globalForLocks = globalThis as unknown as { interviewLocks?: Set<string> };
const locks = (globalForLocks.interviewLocks ??= new Set<string>());

async function withInterview<T>(userId: string, interviewId: string, action: (interview: Interview) => Promise<T>): Promise<T> {
  const owned = { id: interviewId, userId };
  if (!(await prisma.interview.findFirst({ where: owned }))) throw new ApiError(404, "Interview not found");
  if (locks.has(interviewId)) throw new ApiError(409, "This interview is still working on your last request.");
  locks.add(interviewId);
  try {
    // Read again under the lock, because an earlier request may have just finished.
    return await action(await prisma.interview.findFirstOrThrow({ where: owned }));
  } finally {
    locks.delete(interviewId);
  }
}

// "sync" writes each step to disk before the next one begins.
const threadConfig = (interviewId: string) => ({ configurable: { thread_id: interviewId }, durability: "sync" as const });

function toQuestion(state: InterviewState): OpenQuestion {
  const sources = state.context.map(({ number, documentType, filename, section, score }) => ({
    number, documentType, filename, section, score,
  }));
  return { ...state.currentQuestion!, questionNumber: state.turns.length + 1, sources };
}

const savedReport = (interview: Interview) => (interview.report ? (JSON.parse(interview.report) as Report) : null);

// The report is saved by then, so the working state is no longer needed.
async function complete(interviewId: string, report: Report): Promise<Completed> {
  await getCheckpointer().deleteThread(interviewId);
  return { state: "COMPLETED", report };
}

async function currentStep(interviewId: string): Promise<InterviewStep> {
  const { values } = await getInterviewGraph().getState(threadConfig(interviewId));
  const state = values as InterviewState;
  return state.report ? complete(interviewId, state.report) : { state: "IN_PROGRESS", ...toQuestion(state) };
}

// The state of an interview that has no checkpoint yet.
async function newState(interview: Interview): Promise<InterviewState> {
  if ((await prisma.response.count({ where: { interviewId: interview.id } })) > 0) {
    throw new ApiError(409, "The saved progress of this interview is missing. Please start a new one.");
  }
  return initialState({
    userId: interview.userId,
    interviewId: interview.id,
    role: interview.role,
    experience: interview.experience ?? "",
    difficulty: interview.difficulty,
    questionTarget: getInterviewConfig().questionTarget,
    resumeDocumentId: interview.resumeId,
    jobDocumentId: interview.jobId,
    memory: await recallCandidate(interview.userId, interview.id),
  });
}

// Returns the next question or the final report. While a question is open it is
// returned again, unless `skip` is set. After a failure this retries the failed step.
export function nextStep(userId: string, interviewId: string, skip: boolean): Promise<InterviewStep> {
  return withInterview(userId, interviewId, async (interview) => {
    const report = savedReport(interview);
    if (report) return complete(interviewId, report);

    const graph = getInterviewGraph();
    const config = threadConfig(interviewId);
    const { next, values } = await graph.getState(config);
    const skipAnswer = { answer: null };

    if (next.length === 0) {
      await graph.invoke(await newState(interview), config);
    } else if (next.includes("awaitAnswer")) {
      if (skip) await graph.invoke(new Command({ resume: skipAnswer }), config);
    } else if (next.includes("awaitNext")) {
      await graph.invoke(new Command({ resume: true }), config);
    } else if (next.includes("evaluateAnswer")) {
      // The evaluation failed. Go back to the question, or past it.
      if (skip) {
        await graph.updateState(config, applyAnswer(values as InterviewState, skipAnswer), "awaitAnswer");
        await graph.invoke(null, config);
      }
    } else {
      await graph.invoke(null, config);
    }

    return currentStep(interviewId);
  });
}

export function submitAnswer(userId: string, interviewId: string, answer: string): Promise<Evaluation> {
  return withInterview(userId, interviewId, async () => {
    const graph = getInterviewGraph();
    const config = threadConfig(interviewId);
    const { next, values } = await graph.getState(config);

    if (next.includes("awaitAnswer")) {
      await graph.invoke(new Command({ resume: { answer } }), config);
    } else if (next.includes("evaluateAnswer")) {
      // The last evaluation failed, so this answer replaces the one it was for.
      await graph.updateState(config, applyAnswer(values as InterviewState, { answer }), "awaitAnswer");
      await graph.invoke(null, config);
    } else {
      throw new ApiError(409, "There is no open question to answer.");
    }

    return ((await graph.getState(config)).values as InterviewState).turns.at(-1)!.evaluation!;
  });
}

// Ends the interview now, from any point, and reports on what was answered.
export function finishInterview(userId: string, interviewId: string): Promise<InterviewStep> {
  return withInterview(userId, interviewId, async (interview) => {
    const report = savedReport(interview);
    if (report) return complete(interviewId, report);

    const graph = getInterviewGraph();
    const config = threadConfig(interviewId);
    const started = (await graph.getState(config)).next.length > 0;
    const finished = { finished: true, pendingAnswer: null };

    // Continuing from "awaitNext" applies the normal routing, which now leads to the report.
    await graph.updateState(config, started ? finished : { ...(await newState(interview)), ...finished }, "awaitNext");
    await graph.invoke(null, config);
    return currentStep(interviewId);
  });
}

// Everything the page needs to show an interview again. Changes nothing.
export function restoreInterview(userId: string, interviewId: string): Promise<InterviewSnapshot> {
  return withInterview(userId, interviewId, async (interview) => {
    const base = { interviewId, role: interview.role, question: null, pendingAnswer: null, report: null };

    const report = savedReport(interview);
    if (report) {
      const responses = await prisma.response.findMany({ where: { interviewId }, orderBy: { position: "asc" } });
      const turns = responses.map((response) => ({
        question: response.question,
        isFollowUp: response.isFollowUp,
        answer: response.userAnswer,
        evaluation: {
          score: response.score ?? 0,
          strengths: JSON.parse(response.strengths ?? "[]") as string[],
          weaknesses: JSON.parse(response.weaknesses ?? "[]") as string[],
          improvedAnswer: response.improvedAnswer ?? "",
        },
      }));
      return { ...base, phase: "COMPLETED", turns, report };
    }

    const { next, values } = await getInterviewGraph().getState(threadConfig(interviewId));
    if (next.length === 0) {
      await newState(interview); // refuses if progress has been lost
      return { ...base, phase: "NEEDS_QUESTION", turns: [] };
    }

    const state = values as InterviewState;
    const turns = state.turns.map(({ question, isFollowUp, answer, evaluation }) => ({ question, isFollowUp, answer, evaluation }));
    if (next.includes("awaitNext")) return { ...base, phase: "AWAITING_NEXT", turns };
    if (next.includes("awaitAnswer")) return { ...base, phase: "AWAITING_ANSWER", turns, question: toQuestion(state) };
    if (next.includes("evaluateAnswer")) {
      return { ...base, phase: "EVALUATION_FAILED", turns, question: toQuestion(state), pendingAnswer: state.pendingAnswer };
    }
    return { ...base, phase: "NEEDS_QUESTION", turns };
  });
}
