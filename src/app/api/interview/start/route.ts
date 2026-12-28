import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, parseJson } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

const body = z.object({
  role: z.string().trim().max(100).optional(),
  difficulty: z.string().max(20).optional(),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId();

    const { role, difficulty } = await parseJson(req, body);

    const interview = await prisma.interview.create({
      data: {
        userId,
        role: role || "Software Engineer",
        difficulty: difficulty || "Medium",
        interviewType: "Technical",
        status: "IN_PROGRESS",
      },
    });

    return NextResponse.json({ interviewId: interview.id });
  } catch (error) {
    return errorResponse(error, "Failed to start interview");
  }
}
