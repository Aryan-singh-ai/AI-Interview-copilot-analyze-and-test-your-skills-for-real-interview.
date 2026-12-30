import type { InterviewState } from "./state";

const hasDocuments = (state: InterviewState) => Boolean(state.resumeDocumentId || state.jobDocumentId);
const askQuestion = (state: InterviewState) => (hasDocuments(state) ? "retrieveContext" : "generateQuestion");

// Missing analyses run side by side.
export function routeStart(state: InterviewState): ("analyzeResume" | "analyzeJob" | "retrieveContext" | "generateQuestion")[] {
  const missing: ("analyzeResume" | "analyzeJob")[] = [];
  if (state.resumeDocumentId && !state.resumeAnalysis) missing.push("analyzeResume");
  if (state.jobDocumentId && !state.jobAnalysis) missing.push("analyzeJob");
  return missing.length > 0 ? missing : [askQuestion(state)];
}

export function routeNext(state: InterviewState) {
  if (state.finished) return "generateFeedback";
  const last = state.turns.at(-1);
  if (last?.evaluation?.needsFollowUp && !last.isFollowUp) return "generateFollowUp";
  if (state.turns.filter((turn) => !turn.isFollowUp).length >= state.questionTarget) return "generateFeedback";
  return askQuestion(state);
}

export function routeAfterAnswer(state: InterviewState) {
  return state.pendingAnswer === null ? routeNext(state) : "evaluateAnswer";
}

// The next uncovered topic. Topics alternate between what the job needs and what
// the resume claims. Those that went badly in earlier interviews come first and
// those that went well come last. Null when there is nothing left, so the LLM chooses.
export function nextTopic(state: InterviewState): string | null {
  const fromJob = state.jobAnalysis?.requirements ?? [];
  const fromResume = [...(state.resumeAnalysis?.projects ?? []), ...(state.resumeAnalysis?.skills ?? [])];
  const includes = (topics: string[], topic: string) => topics.some((other) => other.toLowerCase() === topic.toLowerCase());
  const priority = (topic: string) =>
    includes(state.memory.weakTopics, topic) ? 0 : includes(state.memory.strongTopics, topic) ? 2 : 1;

  const covered = state.turns.map((turn) => turn.topic);
  const topics = Array.from({ length: Math.max(fromJob.length, fromResume.length) })
    .flatMap((_, i) => [fromJob[i], fromResume[i]])
    .filter((topic) => topic && !includes(covered, topic));
  return topics.sort((a, b) => priority(a) - priority(b))[0] ?? null;
}
