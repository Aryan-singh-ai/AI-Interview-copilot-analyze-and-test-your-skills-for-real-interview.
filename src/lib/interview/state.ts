import { Annotation } from "@langchain/langgraph";
import type { RetrievedChunk } from "@/lib/rag/vectorStore";
import type { Evaluation, JobAnalysis, Report, ResumeAnalysis } from "./schemas";

export type Question = { question: string; hints: string[]; topic: string; isFollowUp: boolean };

// One finished question. A skipped question has no answer and no evaluation.
export type Turn = {
  question: string;
  topic: string;
  isFollowUp: boolean;
  answer: string | null;
  evaluation: Evaluation | null;
};

export const InterviewAnnotation = Annotation.Root({
  // Fixed for the whole interview
  userId: Annotation<string>,
  interviewId: Annotation<string>,
  role: Annotation<string>,
  experience: Annotation<string>,
  difficulty: Annotation<string>,
  questionTarget: Annotation<number>, // main questions; follow-ups are extra
  resumeDocumentId: Annotation<string | null>,
  jobDocumentId: Annotation<string | null>,

  // Filled in as the interview runs
  resumeAnalysis: Annotation<ResumeAnalysis | null>,
  jobAnalysis: Annotation<JobAnalysis | null>,
  focusTopic: Annotation<string | null>,
  context: Annotation<RetrievedChunk[]>,
  currentQuestion: Annotation<Question | null>,
  pendingAnswer: Annotation<string | null>,
  report: Annotation<Report | null>,

  // The conversation so far. Earlier questions, answers, scores, covered topics
  // and progress are all read from here. Nodes return only the turns they add.
  turns: Annotation<Turn[]>({ reducer: (previous, added) => previous.concat(added), default: () => [] }),
});

export type InterviewState = typeof InterviewAnnotation.State;
export type InterviewUpdate = typeof InterviewAnnotation.Update;

export type InterviewSetup = Pick<
  InterviewState,
  "userId" | "interviewId" | "role" | "experience" | "difficulty" | "questionTarget" | "resumeDocumentId" | "jobDocumentId"
>;

export const initialState = (setup: InterviewSetup): InterviewState => ({
  ...setup,
  resumeAnalysis: null,
  jobAnalysis: null,
  focusTopic: null,
  context: [],
  currentQuestion: null,
  pendingAnswer: null,
  report: null,
  turns: [],
});
