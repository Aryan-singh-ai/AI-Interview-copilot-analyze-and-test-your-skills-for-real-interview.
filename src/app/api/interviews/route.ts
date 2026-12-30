import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { hasCheckpoint } from "@/lib/interview/checkpointer";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const userId = await requireUserId();

    const interviews = await prisma.interview.findMany({
      where: { userId },
      include: {
        responses: { orderBy: { position: "asc" } },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const parsedInterviews = await Promise.all(interviews.map(async interview => ({
      ...interview,
      canResume: interview.status === "IN_PROGRESS" && (await hasCheckpoint(interview.id)),
      report: interview.report ? JSON.parse(interview.report) : null,
      responses: interview.responses.map(resp => ({
        ...resp,
        strengths: resp.strengths ? JSON.parse(resp.strengths) : [],
        weaknesses: resp.weaknesses ? JSON.parse(resp.weaknesses) : [],
      }))
    })));

    return NextResponse.json({ interviews: parsedInterviews });
  } catch (error) {
    return errorResponse(error, "Failed to fetch interviews");
  }
}
