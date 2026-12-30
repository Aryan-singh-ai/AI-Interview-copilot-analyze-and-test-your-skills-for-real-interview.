import { ChromaClient, type Where } from "chromadb";
import { ApiError } from "@/lib/api/errors";
import { getAiConfig, getRagConfig } from "@/lib/config";
import type { Chunk } from "./chunk";

export type DocumentType = "RESUME" | "JOB_DESCRIPTION";

export type RetrievedChunk = {
  id: string;
  text: string;
  documentId: string;
  documentType: DocumentType;
  filename: string;
  section: string;
  chunkIndex: number;
  score: number; // cosine similarity; 1 is identical
};

const COLLECTION_PREFIX = "documents-";

function client() {
  const url = new URL(getRagConfig().chromaUrl);
  const ssl = url.protocol === "https:";
  return new ChromaClient({ host: url.hostname, port: Number(url.port) || (ssl ? 443 : 80), ssl });
}

// Vectors from different models cannot be compared, so each model has its own collection.
const collectionName = () =>
  COLLECTION_PREFIX + getAiConfig().embeddingModel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const collection = () =>
  client().getOrCreateCollection({
    name: collectionName(),
    embeddingFunction: null, // embeddings are always supplied by the caller
    configuration: { hnsw: { space: "cosine" } },
  });

async function guard<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    const { name, message } = error as Error;
    if (name === "ChromaConnectionError" || /fetch failed|failed to connect/i.test(message)) {
      throw new ApiError(503, "ChromaDB is not reachable. Start it with: npm run chroma", { cause: error });
    }
    throw new ApiError(502, "ChromaDB could not complete the request.", { cause: error });
  }
}

// Every query is built here, so none can be made without the owner's id.
function ownedBy(userId: string, documentIds?: string[]): Where {
  if (!documentIds) return { userId };
  return { $and: [{ userId }, { documentId: { $in: documentIds } }] };
}

export type DocumentInfo = { id: string; userId: string; type: DocumentType; filename: string };

export function addDocumentVectors(document: DocumentInfo, chunks: Chunk[], embeddings: number[][]): Promise<void> {
  return guard(async () => {
    await (await collection()).upsert({
      ids: chunks.map((chunk) => `${document.id}:${chunk.index}`),
      embeddings,
      documents: chunks.map((chunk) => chunk.text),
      metadatas: chunks.map((chunk) => ({
        userId: document.userId,
        documentId: document.id,
        documentType: document.type,
        filename: document.filename,
        section: chunk.section,
        chunkIndex: chunk.index,
      })),
    });
  });
}

export function searchVectors(
  { userId, embedding, topK, documentIds }: { userId: string; embedding: number[]; topK: number; documentIds?: string[] }
): Promise<RetrievedChunk[]> {
  return guard(async () => {
    const result = await (await collection()).query({
      queryEmbeddings: [embedding],
      nResults: topK,
      where: ownedBy(userId, documentIds),
      include: ["documents", "metadatas", "distances"],
    });
    return result.ids[0].map((id, i) => {
      const metadata = result.metadatas[0][i]!;
      return {
        id,
        text: result.documents[0][i]!,
        documentId: metadata.documentId as string,
        documentType: metadata.documentType as DocumentType,
        filename: metadata.filename as string,
        section: metadata.section as string,
        chunkIndex: metadata.chunkIndex as number,
        score: 1 - result.distances[0][i]!,
      };
    });
  });
}

export function countDocumentVectors(userId: string, documentId: string): Promise<number> {
  return guard(async () => {
    const { ids } = await (await collection()).get({ where: ownedBy(userId, [documentId]), include: [] });
    return ids.length;
  });
}

// The text of these chunks by id. Chunks that were deleted are simply absent.
export function getChunkTexts(userId: string, ids: string[]): Promise<Map<string, string>> {
  return guard(async () => {
    const result = await (await collection()).get({ ids, where: ownedBy(userId), include: ["documents"] });
    return new Map(result.ids.map((id, i) => [id, result.documents[i] ?? ""]));
  });
}

// The document's indexed text, in its original order.
export function getDocumentText(userId: string, documentId: string): Promise<string> {
  return guard(async () => {
    const result = await (await collection()).get({ where: ownedBy(userId, [documentId]), include: ["documents", "metadatas"] });
    return result.documents
      .map((text, i) => ({ text: text ?? "", index: Number(result.metadatas[i]?.chunkIndex) }))
      .sort((a, b) => a.index - b.index)
      .map((chunk) => chunk.text)
      .join("\n\n");
  });
}

// Clears every collection, because the document may have been indexed with an earlier model.
export function deleteDocumentVectors(userId: string, documentId: string): Promise<void> {
  return guard(async () => {
    const collections = await client().listCollections();
    await Promise.all(
      collections
        .filter((item) => item.name.startsWith(COLLECTION_PREFIX))
        .map((item) => item.delete({ where: ownedBy(userId, [documentId]) }))
    );
  });
}
