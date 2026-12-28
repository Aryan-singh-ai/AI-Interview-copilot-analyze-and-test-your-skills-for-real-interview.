import { Annotation } from "@langchain/langgraph";
import type { RetrievedChunk } from "@/lib/rag/vectorStore";
import { NO_MEMORY, type CandidateMemory } from "./memory";
import type { Evaluation, JobAnalysis, Report, ResumeAnalysis } from "./schemas";

export type Question = { question: string; hints: string[]; topic: string; isFollowUp: boolean };

// A retrieved passage without its text, which stays in ChromaDB only. Checkpoints
// are written to disk, and a deleted resume must not live on in them.
export type PassageRef = Omit<RetrievedChunk, "text"> & { number: number };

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
  memory: Annotation<CandidateMemory>, // from the same user's earlier interviews

  // Filled in as the interview runs
  resumeAnalysis: Annotation<ResumeAnalysis | null>,
  jobAnalysis: Annotation<JobAnalysis | null>,
  focusTopic: Annotation<string | null>,
  context: Annotation<PassageRef[]>,
  currentQuestion: Annotation<Question | null>,
  pendingAnswer: Annotation<string | null>,
  finished: Annotation<boolean>, // the candidate ended the interview early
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
> & { memory?: CandidateMemory };

export const initialState = (setup: InterviewSetup): InterviewState => ({
  ...setup,
  memory: setup.memory ?? NO_MEMORY,
  resumeAnalysis: null,
  jobAnalysis: null,
  focusTopic: null,
  context: [],
  currentQuestion: null,
  pendingAnswer: null,
  finished: false,
  report: null,
  turns: [],
});
