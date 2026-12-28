import { prisma } from "@/lib/prisma";
import { WEAK_SCORE } from "@/lib/progress";

// What carries over from a user's earlier interviews. It is worked out from saved
// responses each time, so there is no second copy to keep in step. It holds
// topics and questions only, never the candidate's answers.
export type CandidateMemory = { strongTopics: string[]; weakTopics: string[]; previousQuestions: string[] };

export const NO_MEMORY: CandidateMemory = { strongTopics: [], weakTopics: [], previousQuestions: [] };

const STRONG_SCORE = 8;
const MAX_QUESTIONS = 20;
const MAX_RESPONSES = 100;

type HistoryRow = { topic: string | null; score: number | null; question: string; isFollowUp: boolean };

// Rows are newest first, so the first score seen for a topic is the latest one.
export function summarizeHistory(rows: HistoryRow[]): CandidateMemory {
  const latest = new Map<string, { topic: string; score: number }>();
  for (const { topic, score } of rows) {
    if (topic && score !== null && !latest.has(topic.toLowerCase())) latest.set(topic.toLowerCase(), { topic, score });
  }
  const topics = [...latest.values()];
  return {
    strongTopics: topics.filter((entry) => entry.score >= STRONG_SCORE).map((entry) => entry.topic),
    weakTopics: topics.filter((entry) => entry.score < WEAK_SCORE).map((entry) => entry.topic),
    previousQuestions: rows.filter((row) => !row.isFollowUp).slice(0, MAX_QUESTIONS).map((row) => row.question),
  };
}

export async function recallCandidate(userId: string, currentInterviewId: string): Promise<CandidateMemory> {
  const rows = await prisma.response.findMany({
    where: { interview: { userId }, interviewId: { not: currentInterviewId } },
    orderBy: { createdAt: "desc" },
    take: MAX_RESPONSES,
    select: { topic: true, score: true, question: true, isFollowUp: true },
  });
  return summarizeHistory(rows);
}
