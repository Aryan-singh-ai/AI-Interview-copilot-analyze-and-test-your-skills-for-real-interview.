import { NextResponse } from "next/server";
import { z } from "zod";
import { readDocument, readForm } from "@/lib/api/documentForm";
import { ApiError, errorResponse } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { ingestDocument, toPublicDocument } from "@/lib/rag/ingest";

const documentType = z.enum(["RESUME", "JOB_DESCRIPTION"]);

export async function GET() {
  try {
    const userId = await requireUserId();
    const documents = await prisma.document.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
    return NextResponse.json({ documents: documents.map(toPublicDocument) });
  } catch (error) {
    return errorResponse(error, "Failed to fetch documents");
  }
}

export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const form = await readForm(req);
    const type = documentType.safeParse(form.get("type"));
    if (!type.success) throw new ApiError(400, "type must be RESUME or JOB_DESCRIPTION");

    const document = await ingestDocument({ userId, type: type.data, ...(await readDocument(form, "file")) });
    return NextResponse.json({ document: toPublicDocument(document) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Failed to process document");
  }
}
