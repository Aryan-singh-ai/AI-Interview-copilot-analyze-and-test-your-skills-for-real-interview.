import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, parseJson } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { nextStep } from "@/lib/interview/service";

const body = z.object({
  interviewId: z.string().min(1),
  skip: z.boolean().optional(), // move past an unanswered question
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { interviewId, skip = false } = await parseJson(req, body);
    return NextResponse.json(await nextStep(userId, interviewId, skip));
  } catch (error) {
    return errorResponse(error, "Failed to generate interview question");
  }
}
