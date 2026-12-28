import { completeAs } from "@/lib/ai/models";
import {
  analyzeJobPrompt,
  analyzeResumeTopicsPrompt,
  evaluateAnswerPrompt,
  feedbackPrompt,
  followUpPrompt,
  generateInterviewPrompt,
} from "@/lib/ai/prompts";
import { prisma } from "@/lib/prisma";
import { buildContext } from "@/lib/rag/context";
import { retrieveContext } from "@/lib/rag/retrieve";
import { getChunkTexts, getDocumentText } from "@/lib/rag/vectorStore";
import { nextTopic } from "./routing";
import {
  evaluationSchema,
  feedbackSchema,
  followUpSchema,
  jobAnalysisSchema,
  questionSchema,
  resumeAnalysisSchema,
  type Report,
} from "./schemas";
import type { InterviewState, InterviewUpdate, PassageRef, Turn } from "./state";

// Reads the passages back from ChromaDB. A document deleted since then is left out.
export async function contextText({ userId, context }: InterviewState): Promise<string | null> {
  if (context.length === 0) return null;
  const texts = await getChunkTexts(userId, context.map((passage) => passage.id));
  const chunks = context.flatMap((passage) => (texts.has(passage.id) ? [{ ...passage, text: texts.get(passage.id)! }] : []));
  return chunks.length > 0 ? buildContext(chunks).text : null;
}

export async function analyzeResume(state: InterviewState): Promise<InterviewUpdate> {
  const text = await getDocumentText(state.userId, state.resumeDocumentId!);
  if (!text) return { resumeAnalysis: { summary: "", skills: [], projects: [] } };
  return { resumeAnalysis: await completeAs(analyzeResumeTopicsPrompt(text), resumeAnalysisSchema) };
}

export async function analyzeJob(state: InterviewState): Promise<InterviewUpdate> {
  const text = await getDocumentText(state.userId, state.jobDocumentId!);
  if (!text) return { jobAnalysis: { summary: "", requirements: [] } };
  return { jobAnalysis: await completeAs(analyzeJobPrompt(text), jobAnalysisSchema) };
}

export async function retrieveInterviewContext(state: InterviewState) {
  const focusTopic = nextTopic(state);
  const { chunks } = await retrieveContext({
    userId: state.userId,
    query: focusTopic ?? `${state.role} skills and experience`,
    documentIds: [state.resumeDocumentId, state.jobDocumentId].filter((id) => id !== null),
  });
  const context: PassageRef[] = buildContext(chunks).sources.map((source) => ({
    id: source.id,
    number: source.number,
    documentId: source.documentId,
    documentType: source.documentType,
    filename: source.filename,
    section: source.section,
    chunkIndex: source.chunkIndex,
    score: source.score,
  }));
  return { focusTopic, context } satisfies InterviewUpdate;
}

export async function generateQuestion(state: InterviewState) {
  const { question, hints, topic } = await completeAs(
    generateInterviewPrompt({
      role: state.role,
      experience: state.experience,
      difficulty: state.difficulty,
      focusTopic: state.focusTopic,
      context: await contextText(state),
      previousQuestions: [...state.memory.previousQuestions, ...state.turns.map((turn) => turn.question)],
      strongTopics: state.memory.strongTopics,
      weakTopics: state.memory.weakTopics,
    }),
    questionSchema
  );
  return { currentQuestion: { question, hints, topic: state.focusTopic ?? topic, isFollowUp: false } } satisfies InterviewUpdate;
}

export async function generateFollowUp(state: InterviewState) {
  const { question, answer, topic, evaluation } = state.turns.at(-1)!;
  const followUp = await completeAs(
    followUpPrompt({ role: state.role, question, answer: answer!, weaknesses: evaluation!.weaknesses, context: await contextText(state) }),
    followUpSchema
  );
  return { currentQuestion: { ...followUp, topic, isFollowUp: true } } satisfies InterviewUpdate;
}

export async function evaluateAnswer(state: InterviewState) {
  const { question, topic, isFollowUp } = state.currentQuestion!;
  const answer = state.pendingAnswer!;
  const evaluation = await completeAs(
    evaluateAnswerPrompt({ role: state.role, question, answer, context: await contextText(state) }),
    evaluationSchema
  );

  const { interviewId } = state;
  const position = state.turns.length;
  const data = {
    interviewId,
    position,
    question,
    topic,
    isFollowUp,
    userAnswer: answer,
    score: evaluation.score,
    feedback: evaluation.improvedAnswer,
    strengths: JSON.stringify(evaluation.strengths),
    weaknesses: JSON.stringify(evaluation.weaknesses),
    improvedAnswer: evaluation.improvedAnswer,
  };
  // LangGraph may run a node again after a failure, so the id is fixed per turn.
  const id = `${interviewId}:${position}`;
  await prisma.response.upsert({ where: { id }, create: { id, ...data }, update: data });
  const { _avg } = await prisma.response.aggregate({ where: { interviewId }, _avg: { score: true } });
  await prisma.interview.update({ where: { id: interviewId }, data: { overallScore: _avg.score } });

  const turn: Turn = { question, topic, isFollowUp, answer, evaluation };
  return { turns: [turn], pendingAnswer: null } satisfies InterviewUpdate;
}

export async function generateFeedback(state: InterviewState) {
  const answered = state.turns.filter((turn) => turn.evaluation !== null);
  const scores = answered.map((turn) => turn.evaluation!.score);
  const feedback =
    answered.length > 0
      ? await completeAs(feedbackPrompt({ role: state.role, turns: answered }), feedbackSchema)
      : { summary: "No questions were answered, so there is nothing to assess.", strengths: [], improvements: [] };

  // The score is calculated here rather than left to the LLM.
  const report: Report = {
    ...feedback,
    overallScore: scores.length > 0 ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : null,
    questionsAnswered: answered.length,
  };
  await prisma.interview.update({
    where: { id: state.interviewId },
    data: { status: "COMPLETED", completedAt: new Date(), report: JSON.stringify(report) },
  });
  return { report, currentQuestion: null } satisfies InterviewUpdate;
}
