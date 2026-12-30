import { embedQuery } from "@/lib/ai/models";
import { getRagConfig } from "@/lib/config";
import { searchVectors, type RetrievedChunk } from "./vectorStore";

export type Retrieval = {
  chunks: RetrievedChunk[]; // most relevant first
  timings: { embeddingMs: number; retrievalMs: number };
};

export async function retrieveContext(
  { userId, query, documentIds, topK = getRagConfig().topK }: { userId: string; query: string; documentIds?: string[]; topK?: number }
): Promise<Retrieval> {
  if (documentIds?.length === 0) return { chunks: [], timings: { embeddingMs: 0, retrievalMs: 0 } };

  const start = performance.now();
  const embedding = await embedQuery(query);
  const embedded = performance.now();
  const chunks = await searchVectors({ userId, embedding, topK, documentIds });
  return { chunks, timings: { embeddingMs: embedded - start, retrievalMs: performance.now() - embedded } };
}
