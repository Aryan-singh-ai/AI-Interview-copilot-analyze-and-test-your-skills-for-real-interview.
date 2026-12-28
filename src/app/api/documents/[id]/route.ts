import { NextResponse } from "next/server";
import { readDocument, readForm } from "@/lib/api/documentForm";
import { errorResponse } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { deleteDocument, getOwnedDocument, ingestDocument, toPublicDocument } from "@/lib/rag/ingest";
import type { DocumentType } from "@/lib/rag/vectorStore";

type Context = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Context) {
  try {
    const userId = await requireUserId();
    const { id, type } = await getOwnedDocument(userId, (await params).id);
    const content = await readDocument(await readForm(req), "file");
    const document = await ingestDocument({ userId, type: type as DocumentType, documentId: id, ...content });
    return NextResponse.json({ document: toPublicDocument(document) });
  } catch (error) {
    return errorResponse(error, "Failed to replace document");
  }
}

export async function DELETE(_req: Request, { params }: Context) {
  try {
    await deleteDocument(await requireUserId(), (await params).id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, "Failed to delete document");
  }
}
