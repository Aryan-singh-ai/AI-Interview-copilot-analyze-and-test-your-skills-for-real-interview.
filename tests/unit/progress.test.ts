import { expect, test } from "vitest";
import { latestTopicScores, weakestTopics, weeklyAverages } from "@/lib/progress";

const at = (day: number, hour = 12) => new Date(2026, 5, day, hour).toISOString();

test("the last seven days end today, and days without answers have no value", () => {
  const answers = [
    { score: 4, createdAt: at(10, 1) },
    { score: 8, createdAt: at(10, 23) },
    { score: 7, createdAt: at(4) },
    { score: 1, createdAt: at(3) }, // eight days ago
    { score: null, createdAt: at(9) },
  ];
  const week = weeklyAverages(answers, new Date(2026, 5, 10, 13));
  expect(week.map((day) => day.average)).toEqual([7, null, null, null, null, null, 6]);
  expect(week.map((day) => day.label)).toEqual(["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"]);
});

test("the newest score counts for a topic, whatever the order or capitals", () => {
  const scores = latestTopicScores([
    { topic: "Redis", score: 9, createdAt: at(1) },
    { topic: "redis", score: 3, createdAt: at(5) },
    { topic: null, score: 2, createdAt: at(6) },
    { topic: "SQL", score: null, createdAt: at(6) },
  ]);
  expect(scores).toEqual([{ topic: "redis", score: 3 }]);
});

test("lists only weak topics, weakest first, up to five", () => {
  const answers = [5, 1, 9, 6, 2, 3, 4, 0].map((score, i) => ({ topic: `T${score}`, score, createdAt: at(i + 1) }));
  expect(weakestTopics(answers).map((entry) => entry.score)).toEqual([0, 1, 2, 3, 4]);
  expect(weakestTopics([{ topic: "Go", score: 6, createdAt: at(1) }])).toEqual([]);
});
