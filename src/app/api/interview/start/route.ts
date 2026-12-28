import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, errorResponse, parseJson } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { getOwnedDocument } from "@/lib/rag/ingest";
import type { DocumentType } from "@/lib/rag/vectorStore";

const body = z.object({
  role: z.string().trim().max(100).optional(),
  difficulty: z.string().max(20).optional(),
  experience: z.string().max(100).optional(),
  resumeId: z.string().nullish(),
  jobId: z.string().nullish(),
});

async function requireReady(userId: string, id: string | null | undefined, type: DocumentType) {
  if (!id) return;
  const document = await getOwnedDocument(userId, id);
  if (document.type !== type) throw new ApiError(400, "That document is of the wrong type.");
  if (document.status !== "READY") throw new ApiError(409, "That document has not been processed. Please upload it again.");
}

export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { role, difficulty, experience, resumeId, jobId } = await parseJson(req, body);
    await requireReady(userId, resumeId, "RESUME");
    await requireReady(userId, jobId, "JOB_DESCRIPTION");

    const interview = await prisma.interview.create({
      data: {
        userId,
        role: role || "Software Engineer",
        difficulty: difficulty || "Medium",
        interviewType: "Technical",
        status: "IN_PROGRESS",
        experience,
        resumeId,
        jobId,
      },
    });

    return NextResponse.json({ interviewId: interview.id });
  } catch (error) {
    return errorResponse(error, "Failed to start interview");
  }
}
