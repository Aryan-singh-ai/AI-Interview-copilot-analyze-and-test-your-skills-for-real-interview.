import { createHash } from "node:crypto";
import type { Document } from "@prisma/client";
import { embedTexts } from "@/lib/ai/models";
import { ApiError } from "@/lib/api/errors";
import { getAiConfig, getRagConfig } from "@/lib/config";
import { prisma } from "@/lib/prisma";
import { chunkDocument } from "./chunk";
import { prepareText } from "./extract";
import { addDocumentVectors, countDocumentVectors, deleteDocumentVectors, type DocumentType } from "./vectorStore";

export type IngestInput = {
  userId: string;
  type: DocumentType;
  filename: string;
  text: string;
  documentId?: string; // replace this document instead of adding one
};

const hashText = (text: string) => createHash("sha256").update(text).digest("hex");

function currentIndexVersion() {
  const { chunkSize, chunkOverlap } = getRagConfig();
  return `${getAiConfig().embeddingModel}|${chunkSize}|${chunkOverlap}`;
}

export function toPublicDocument({ id, type, filename, status, error, chunkCount, createdAt, updatedAt }: Document) {
  return { id, type, filename, status, error, chunkCount, createdAt, updatedAt };
}

export function findByText(userId: string, type: DocumentType, rawText: string) {
  const contentHash = hashText(prepareText(rawText));
  return prisma.document.findUnique({ where: { userId_type_contentHash: { userId, type, contentHash } } });
}

export async function getOwnedDocument(userId: string, id: string): Promise<Document> {
  const document = await prisma.document.findFirst({ where: { id, userId } });
  if (!document) throw new ApiError(404, "Document not found");
  return document;
}

// Embeds before touching the old index, so a failed embedding call loses nothing.
async function indexText(document: Document, filename: string, text: string) {
  const chunks = await chunkDocument(text, getRagConfig());
  const embeddings = await embedTexts(chunks.map((chunk) => chunk.text));
  await deleteDocumentVectors(document.userId, document.id);
  await addDocumentVectors({ ...document, type: document.type as DocumentType, filename }, chunks, embeddings);
  return chunks.length;
}

async function markReady(document: Document, data: { filename: string; contentHash: string; chunkCount: number }) {
  const { count } = await prisma.document.updateMany({
    where: { id: document.id },
    data: {
      ...data,
      status: "READY",
      error: null,
      indexVersion: currentIndexVersion(),
      analysis: data.contentHash === document.contentHash ? undefined : null,
    },
  });
  if (count === 0) {
    // Deleted while it was being indexed.
    await deleteDocumentVectors(document.userId, document.id);
    throw new ApiError(404, "Document not found");
  }
  return getOwnedDocument(document.userId, document.id);
}

async function replaceDocument(documentId: string, input: IngestInput, text: string) {
  const document = await getOwnedDocument(input.userId, documentId);
  const contentHash = hashText(text);
  const duplicate = await prisma.document.findFirst({
    where: { userId: input.userId, type: document.type, contentHash, NOT: { id: documentId } },
  });
  if (duplicate) throw new ApiError(409, "You already have another document with this content.");
  const chunkCount = await indexText(document, input.filename, text);
  return markReady(document, { filename: input.filename, contentHash, chunkCount });
}

export async function ingestDocument(input: IngestInput): Promise<Document> {
  const text = prepareText(input.text);
  if (input.documentId) return replaceDocument(input.documentId, input, text);

  const { userId, type, filename } = input;
  const contentHash = hashText(text);
  const document = await prisma.document.upsert({
    where: { userId_type_contentHash: { userId, type, contentHash } },
    create: { userId, type, filename, contentHash },
    update: {},
  });

  try {
    const isCurrent =
      document.status === "READY" &&
      document.indexVersion === currentIndexVersion() &&
      (await countDocumentVectors(userId, document.id)) === document.chunkCount;
    if (isCurrent) return document;

    const chunkCount = await indexText(document, filename, text);
    return await markReady(document, { filename, contentHash, chunkCount });
  } catch (error) {
    await prisma.document.updateMany({
      where: { id: document.id },
      data: { status: "FAILED", chunkCount: 0, error: error instanceof ApiError ? error.message : "Processing failed" },
    });
    throw error;
  }
}

export async function deleteDocument(userId: string, id: string): Promise<void> {
  const document = await getOwnedDocument(userId, id);
  await deleteDocumentVectors(userId, document.id);
  await prisma.document.deleteMany({ where: { id: document.id, userId } });
}
