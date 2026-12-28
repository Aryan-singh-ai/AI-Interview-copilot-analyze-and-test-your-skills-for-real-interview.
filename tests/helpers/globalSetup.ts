import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { startStubLLM } from "./stubLLM";

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

// Starts a real ChromaDB, a real SQLite database and a stub LLM API, all temporary.
export default async function setup() {
  const dir = mkdtempSync(path.join(tmpdir(), "interview-test-"));
  const stub = await startStubLLM();
  const chromaUrl = `http://127.0.0.1:${await freePort()}`;

  Object.assign(process.env, {
    DATABASE_URL: `file:${path.join(dir, "test.db").replaceAll("\\", "/")}`,
    SESSION_SECRET: "test-secret-that-is-at-least-32-characters",
    OPENAI_API_KEY: "test-key",
    OPENAI_BASE_URL: stub.url,
    CHROMA_URL: chromaUrl,
    CHROMA_DATA_PATH: path.join(dir, "chroma"),
    CHECKPOINT_DB_PATH: path.join(dir, "checkpoints.db"),
    // Pinned so that a developer's own .env cannot change test results.
    OTP_DEV_LOG: "false",
    LLM_MODEL: "test/chat",
    EMBEDDING_MODEL: "test/embedding",
    AI_MAX_RETRIES: "3",
    INTERVIEW_QUESTIONS: "5",
    RAG_CHUNK_SIZE: "1000",
    RAG_CHUNK_OVERLAP: "150",
    RAG_TOP_K: "5",
    GMAIL_USER: "sender@example.test",
    GMAIL_APP_PASSWORD: "unused",
  });

  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { stdio: "pipe" });

  const chroma = spawn(process.execPath, ["scripts/chroma.mjs"], { stdio: "ignore" });
  for (let attempt = 0; ; attempt++) {
    const ok = await fetch(`${chromaUrl}/api/v2/heartbeat`).then((r) => r.ok, () => false);
    if (ok) break;
    if (attempt > 80) throw new Error("ChromaDB did not start");
    await new Promise((r) => setTimeout(r, 250));
  }

  return async () => {
    await Promise.all([new Promise((r) => { chroma.once("exit", r); chroma.kill(); }), stub.close()]);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
}
