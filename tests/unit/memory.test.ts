import { expect, test } from "vitest";
import { summarizeHistory } from "@/lib/interview/memory";

const row = (topic: string | null, score: number | null, question = "Q", isFollowUp = false) => ({ topic, score, question, isFollowUp });

test("the most recent score decides whether a topic is strong or needs work", () => {
  const memory = summarizeHistory([row("Redis", 9), row("SQL", 3), row("redis", 2), row("sql", 9), row("Docker", 7)]);
  expect(memory.strongTopics).toEqual(["Redis"]);
  expect(memory.weakTopics).toEqual(["SQL"]);
});

test("remembers recent main questions, up to a limit", () => {
  const rows = [row("a", 5, "Follow-up?", true), ...Array.from({ length: 40 }, (_, i) => row("a", 5, `Q${i}`))];
  const { previousQuestions } = summarizeHistory(rows);
  expect(previousQuestions).toHaveLength(20);
  expect(previousQuestions[0]).toBe("Q0");
});

test("old answers without a topic or score are tolerated", () => {
  expect(summarizeHistory([row(null, 9), row("SQL", null)])).toEqual({ strongTopics: [], weakTopics: [], previousQuestions: ["Q", "Q"] });
});
