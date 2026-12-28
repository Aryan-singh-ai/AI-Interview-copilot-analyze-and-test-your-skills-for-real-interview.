import { END, interrupt, MemorySaver, START, StateGraph } from "@langchain/langgraph";
import {
  analyzeJob,
  analyzeResume,
  evaluateAnswer,
  generateFeedback,
  generateFollowUp,
  generateQuestion,
  retrieveInterviewContext,
} from "./nodes";
import { routeAfterAnswer, routeNext, routeStart } from "./routing";
import { InterviewAnnotation, type InterviewState, type InterviewUpdate } from "./state";

export type AnswerInput = { answer: string | null }; // null skips the question

export function applyAnswer(state: InterviewState, { answer }: AnswerInput): InterviewUpdate {
  if (answer !== null) return { pendingAnswer: answer };
  const { question, topic, isFollowUp } = state.currentQuestion!;
  return { pendingAnswer: null, turns: [{ question, topic, isFollowUp, answer: null, evaluation: null }] };
}

// The two places where the workflow stops and waits for the candidate.
const awaitAnswer = (state: InterviewState) => applyAnswer(state, interrupt<string, AnswerInput>("answer"));
const awaitNext = () => {
  interrupt("next");
  return {};
};

const NEXT_STEPS = ["generateFollowUp", "retrieveContext", "generateQuestion", "generateFeedback"] as const;

const workflow = new StateGraph(InterviewAnnotation)
  .addNode("analyzeResume", analyzeResume)
  .addNode("analyzeJob", analyzeJob)
  .addNode("retrieveContext", retrieveInterviewContext)
  .addNode("generateQuestion", generateQuestion)
  .addNode("awaitAnswer", awaitAnswer)
  .addNode("evaluateAnswer", evaluateAnswer)
  .addNode("awaitNext", awaitNext)
  .addNode("generateFollowUp", generateFollowUp)
  .addNode("generateFeedback", generateFeedback)
  .addConditionalEdges(START, routeStart, ["analyzeResume", "analyzeJob", "retrieveContext", "generateQuestion"])
  .addEdge("analyzeResume", "retrieveContext")
  .addEdge("analyzeJob", "retrieveContext")
  .addEdge("retrieveContext", "generateQuestion")
  .addEdge("generateQuestion", "awaitAnswer")
  .addEdge("generateFollowUp", "awaitAnswer")
  .addConditionalEdges("awaitAnswer", routeAfterAnswer, ["evaluateAnswer", ...NEXT_STEPS])
  .addEdge("evaluateAnswer", "awaitNext")
  .addConditionalEdges("awaitNext", routeNext, [...NEXT_STEPS])
  .addEdge("generateFeedback", END);

// Phase 4 replaces MemorySaver with a database, so interviews survive a restart.
// Attached to globalThis so that every route bundle shares one store.
const globalForGraph = globalThis as unknown as { interviewMemory?: MemorySaver };

export function getInterviewGraph() {
  return workflow.compile({ checkpointer: (globalForGraph.interviewMemory ??= new MemorySaver()) });
}

export function resetInterviewMemory() {
  globalForGraph.interviewMemory = undefined;
}
