import { Command } from "@langchain/langgraph";
import type { Interview } from "@prisma/client";
import { ApiError } from "@/lib/api/errors";
import { getInterviewConfig } from "@/lib/config";
import { prisma } from "@/lib/prisma";
import { buildContext } from "@/lib/rag/context";
import { applyAnswer, getInterviewGraph } from "./graph";
import type { Evaluation, Report } from "./schemas";
import { initialState, type InterviewState } from "./state";

export type InterviewStep =
  | {
      state: "IN_PROGRESS";
      question: string;
      hints: string[];
      topic: string;
      isFollowUp: boolean;
      questionNumber: number;
      sources: { number: number; documentType: string; filename: string; section: string; score: number }[];
    }
  | { state: "COMPLETED"; report: Report };

// Stops a double click from advancing one interview twice. Holds for a single server process.
const globalForLocks = globalThis as unknown as { interviewLocks?: Set<string> };
const locks = (globalForLocks.interviewLocks ??= new Set<string>());

async function withInterview<T>(userId: string, interviewId: string, action: (interview: Interview) => Promise<T>): Promise<T> {
  const interview = await prisma.interview.findFirst({ where: { id: interviewId, userId } });
  if (!interview) throw new ApiError(404, "Interview not found");
  if (locks.has(interviewId)) throw new ApiError(409, "This interview is still working on your last request.");
  locks.add(interviewId);
  try {
    return await action(interview);
  } finally {
    locks.delete(interviewId);
  }
}

const threadConfig = (interviewId: string) => ({ configurable: { thread_id: interviewId } });

function toStep(state: InterviewState): InterviewStep {
  if (state.report) return { state: "COMPLETED", report: state.report };
  const sources = buildContext(state.context).sources.map(({ number, documentType, filename, section, score }) => ({
    number, documentType, filename, section, score,
  }));
  return { state: "IN_PROGRESS", ...state.currentQuestion!, questionNumber: state.turns.length + 1, sources };
}

// Returns the next question or the final report. While a question is open it is
// returned again, unless `skip` is set. After a failure this retries the failed step.
export function nextStep(userId: string, interviewId: string, skip: boolean): Promise<InterviewStep> {
  return withInterview(userId, interviewId, async (interview) => {
    if (interview.report) return { state: "COMPLETED", report: JSON.parse(interview.report) as Report };

    const graph = getInterviewGraph();
    const config = threadConfig(interviewId);
    const { next, values } = await graph.getState(config);
    const skipAnswer = { answer: null };

    if (next.length === 0) {
      if ((await prisma.response.count({ where: { interviewId } })) > 0) {
        throw new ApiError(409, "The server restarted and this interview cannot be continued. Please start a new one.");
      }
      await graph.invoke(
        initialState({
          userId,
          interviewId,
          role: interview.role,
          experience: interview.experience ?? "",
          difficulty: interview.difficulty,
          questionTarget: getInterviewConfig().questionTarget,
          resumeDocumentId: interview.resumeId,
          jobDocumentId: interview.jobId,
        }),
        config
      );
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

    return toStep((await graph.getState(config)).values as InterviewState);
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
