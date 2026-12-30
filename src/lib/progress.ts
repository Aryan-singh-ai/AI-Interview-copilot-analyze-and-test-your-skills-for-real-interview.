// Figures for the dashboard, worked out from saved answers.

type Answer = { score: number | null; createdAt: string | Date };
type TopicAnswer = Answer & { topic: string | null };
export type TopicScore = { topic: string; score: number };

export const WEAK_SCORE = 6;
const MAX_TOPICS = 5;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The average score for each of the last seven days, oldest first, in local time.
export function weeklyAverages(answers: Answer[], now = new Date()): { label: string; average: number | null }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
    const scores = answers.flatMap(({ score, createdAt }) =>
      score !== null && new Date(createdAt).toDateString() === day.toDateString() ? [score] : []
    );
    return { label: DAYS[day.getDay()], average: scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null };
  });
}

// The newest score for each topic, ignoring capitals.
export function latestTopicScores(answers: TopicAnswer[]): TopicScore[] {
  const newestFirst = [...answers].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  const latest = new Map<string, TopicScore>();
  for (const { topic, score } of newestFirst) {
    if (topic && score !== null && !latest.has(topic.toLowerCase())) latest.set(topic.toLowerCase(), { topic, score });
  }
  return [...latest.values()];
}

export const weakestTopics = (answers: TopicAnswer[]) =>
  latestTopicScores(answers).filter(({ score }) => score < WEAK_SCORE).sort((a, b) => a.score - b.score).slice(0, MAX_TOPICS);
