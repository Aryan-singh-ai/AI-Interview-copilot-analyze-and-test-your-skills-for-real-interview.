import { expect, test } from "vitest";
import { createUser, signInAs } from "../helpers/app";
import { prisma } from "@/lib/prisma";
import { GET as interviews } from "@/app/api/interviews/route";

test("answers come back in the order they were given", async () => {
  const user = await createUser();
  const interview = await prisma.interview.create({ data: { userId: user.id, role: "Backend Developer", interviewType: "Technical", difficulty: "medium" } });
  for (const position of [2, 0, 1]) {
    await prisma.response.create({ data: { interviewId: interview.id, position, question: `Q${position}`, userAnswer: "A", score: 5 } });
  }
  signInAs(user.id);
  const { interviews: [saved] } = await (await interviews()).json();
  expect(saved.responses.map((response: { question: string }) => response.question)).toEqual(["Q0", "Q1", "Q2"]);
});
