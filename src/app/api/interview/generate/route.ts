import { NextResponse } from "next/server";
import { z } from "zod";
import { completeJson } from "@/lib/ai/models";
import { generateInterviewPrompt } from "@/lib/ai/prompts";
import { errorResponse, parseJson } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";

const body = z.object({
  role: z.string().trim().min(1).max(100),
  experience: z.string().max(100),
  difficulty: z.string().max(20),
});

export async function POST(req: Request) {
  try {
    await requireUserId();
    const { role, experience, difficulty } = await parseJson(req, body);
    return NextResponse.json(await completeJson(generateInterviewPrompt(role, experience, difficulty)));
  } catch (error) {
    return errorResponse(error, "Failed to generate interview question");
  }
}
