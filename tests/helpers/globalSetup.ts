import { startTemporaryServices } from "./services";
import { startStubLLM } from "./stubLLM";

// Tests use a real ChromaDB, real SQLite databases and a stub LLM API, all temporary.
export default async function setup() {
  const stub = await startStubLLM();
  Object.assign(process.env, {
    SESSION_SECRET: "test-secret-that-is-at-least-32-characters",
    OPENAI_API_KEY: "test-key",
    OPENAI_BASE_URL: stub.url,
    // Pinned so that a developer's own .env cannot change test results.
    OTP_DEV_LOG: "false",
    LLM_MODEL: "test/chat",
    JUDGE_MODEL: "",
    EMBEDDING_MODEL: "test/embedding",
    AI_MAX_RETRIES: "3",
    INTERVIEW_QUESTIONS: "5",
    RAG_CHUNK_SIZE: "1000",
    RAG_CHUNK_OVERLAP: "150",
    RAG_TOP_K: "5",
    GMAIL_USER: "sender@example.test",
    GMAIL_APP_PASSWORD: "unused",
  });
  const stopServices = await startTemporaryServices();
  return async () => {
    await Promise.all([stopServices(), stub.close()]);
  };
}
