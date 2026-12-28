import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, parseJson } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { submitAnswer } from "@/lib/interview/service";

const body = z.object({
  interviewId: z.string().min(1),
  answer: z.string().trim().min(1).max(20_000),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { interviewId, answer } = await parseJson(req, body);
    return NextResponse.json(await submitAnswer(userId, interviewId, answer));
  } catch (error) {
    return errorResponse(error, "Failed to evaluate answer");
  }
}
