import { NextResponse } from "next/server";
import { z } from "zod";
import { completeAs } from "@/lib/ai/models";
import { analyzeResumePrompt } from "@/lib/ai/prompts";
import { readDocument, readForm } from "@/lib/api/documentForm";
import { errorResponse } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { prepareText } from "@/lib/rag/extract";
import { findByText, ingestDocument, toPublicDocument } from "@/lib/rag/ingest";

const analysisSchema = z.object({
  topRoles: z.array(z.string()).min(1),
  experienceYears: z.coerce.string(),
  experienceLevel: z.string(),
  profileSummary: z.string(),
});

export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { filename, text: rawText } = await readDocument(await readForm(req), "resume");
    const text = prepareText(rawText);
    const saved = (await findByText(userId, "RESUME", text))?.analysis;

    // Role detection does not depend on the index, so an indexing problem is
    // reported in `document` instead of failing the whole request.
    const [analysis, indexing] = await Promise.allSettled([
      saved ? analysisSchema.parse(JSON.parse(saved)) : completeAs(analyzeResumePrompt(text), analysisSchema),
      ingestDocument({ userId, type: "RESUME", filename, text }),
    ]);
    if (indexing.status === "rejected") console.error("Resume indexing failed:", indexing.reason);
    if (analysis.status === "rejected") throw analysis.reason;

    const stored = await findByText(userId, "RESUME", text);
    if (stored && !saved) {
      await prisma.document.updateMany({ where: { id: stored.id }, data: { analysis: JSON.stringify(analysis.value) } });
    }
    return NextResponse.json({ ...analysis.value, success: true, document: stored && toPublicDocument(stored) });
  } catch (error) {
    return errorResponse(error, "Failed to analyze resume");
  }
}
