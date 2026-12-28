import { NextResponse } from "next/server";
import { z } from "zod";
import { completeJson } from "@/lib/ai/models";
import { evaluateAnswerPrompt } from "@/lib/ai/prompts";
import { ApiError, errorResponse, parseJson } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

const body = z.object({
  question: z.string().min(1).max(5000),
  answer: z.string().trim().min(1).max(20_000),
  role: z.string().max(100),
  interviewId: z.string().nullish(),
});

// The shape requested in evaluateAnswerPrompt. Phase 3 replaces this cast with validation.
type Evaluation = { score: number; strengths: string[]; weaknesses: string[]; improvedAnswer: string };

export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { answer, question, role, interviewId } = await parseJson(req, body);

    if (interviewId && !(await prisma.interview.findFirst({ where: { id: interviewId, userId } }))) {
      throw new ApiError(404, "Interview not found");
    }

    const data = (await completeJson(evaluateAnswerPrompt(question, answer, role))) as Evaluation;

    // Save to DB if interviewId exists
    if (interviewId) {
      await prisma.response.create({
        data: {
          interviewId,
          question,
          userAnswer: answer,
          score: data.score,
          feedback: data.improvedAnswer,
          strengths: JSON.stringify(data.strengths),
          weaknesses: JSON.stringify(data.weaknesses),
          improvedAnswer: data.improvedAnswer,
        }
      });

      // Update overall interview score (simple average for MVP)
      const allResponses = await prisma.response.findMany({ where: { interviewId } });
      const avgScore = allResponses.reduce((acc, curr) => acc + (curr.score || 0), 0) / allResponses.length;
      
      await prisma.interview.update({
        where: { id: interviewId },
        data: { overallScore: avgScore }
      });
    }

    return NextResponse.json(data);
  } catch (error) {
    return errorResponse(error, "Failed to evaluate answer");
  }
}
