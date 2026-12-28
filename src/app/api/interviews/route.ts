import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const userId = await requireUserId();

    const interviews = await prisma.interview.findMany({
      where: { userId },
      include: {
        responses: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const parsedInterviews = interviews.map(interview => ({
      ...interview,
      report: interview.report ? JSON.parse(interview.report) : null,
      responses: interview.responses.map(resp => ({
        ...resp,
        strengths: resp.strengths ? JSON.parse(resp.strengths) : [],
        weaknesses: resp.weaknesses ? JSON.parse(resp.weaknesses) : [],
      }))
    }));

    return NextResponse.json({ interviews: parsedInterviews });
  } catch (error) {
    return errorResponse(error, "Failed to fetch interviews");
  }
}
