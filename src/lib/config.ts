function number(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

export const LIMITS = {
  uploadBytes: 5 * 1024 * 1024,
  pdfPages: 50,
  minDocumentChars: 50,
  maxDocumentChars: 100_000,
};

export function getRagConfig() {
  const chunkSize = number("RAG_CHUNK_SIZE", 1000, 100, 8000);
  return {
    chunkSize,
    chunkOverlap: number("RAG_CHUNK_OVERLAP", 150, 0, Math.floor(chunkSize / 2)),
    topK: number("RAG_TOP_K", 5, 1, 50),
    chromaUrl: process.env.CHROMA_URL || "http://127.0.0.1:8000",
  };
}

export function getInterviewConfig() {
  return {
    questionTarget: number("INTERVIEW_QUESTIONS", 5, 1, 20),
    checkpointPath: process.env.CHECKPOINT_DB_PATH || "./prisma/checkpoints.db",
  };
}

export function getAiConfig() {
  return {
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    llmModel: process.env.LLM_MODEL || "openai/gpt-4o-mini",
    embeddingModel: process.env.EMBEDDING_MODEL || "openai/text-embedding-3-small",
    maxRetries: number("AI_MAX_RETRIES", 3, 0, 10),
  };
}
