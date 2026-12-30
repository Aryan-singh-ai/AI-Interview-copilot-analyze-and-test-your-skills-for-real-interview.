import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

// Starts a real ChromaDB and creates real SQLite databases, all temporary, and
// points the app's settings at them. Returns a function that removes everything.
export async function startTemporaryServices(): Promise<() => Promise<void>> {
  const dir = mkdtempSync(path.join(tmpdir(), "interview-test-"));
  const chromaUrl = `http://127.0.0.1:${await freePort()}`;
  Object.assign(process.env, {
    DATABASE_URL: `file:${path.join(dir, "test.db").replaceAll("\\", "/")}`,
    CHECKPOINT_DB_PATH: path.join(dir, "checkpoints.db"),
    CHROMA_URL: chromaUrl,
    CHROMA_DATA_PATH: path.join(dir, "chroma"),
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
    await new Promise((r) => { chroma.once("exit", r); chroma.kill(); });
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
}
