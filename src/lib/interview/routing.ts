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
  const last = state.turns.at(-1);
  if (last?.evaluation?.needsFollowUp && !last.isFollowUp) return "generateFollowUp";
  if (state.turns.filter((turn) => !turn.isFollowUp).length >= state.questionTarget) return "generateFeedback";
  return askQuestion(state);
}

export function routeAfterAnswer(state: InterviewState) {
  return state.pendingAnswer === null ? routeNext(state) : "evaluateAnswer";
}

// The next uncovered topic, alternating between what the job needs and what the
// resume claims. Null when there is nothing left, so the LLM chooses freely.
export function nextTopic(state: InterviewState): string | null {
  const fromJob = state.jobAnalysis?.requirements ?? [];
  const fromResume = [...(state.resumeAnalysis?.projects ?? []), ...(state.resumeAnalysis?.skills ?? [])];
  const covered = new Set(state.turns.map((turn) => turn.topic.toLowerCase()));

  for (let i = 0; i < Math.max(fromJob.length, fromResume.length); i++) {
    for (const topic of [fromJob[i], fromResume[i]]) {
      if (topic && !covered.has(topic.toLowerCase())) return topic;
    }
  }
  return null;
}
