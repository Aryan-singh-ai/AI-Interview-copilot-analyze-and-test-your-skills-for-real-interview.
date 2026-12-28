// Starts a local ChromaDB server that keeps its data in ./.chroma
//
// chromadb 3.5 ships a Windows x64 binary, but its own `chroma run` command
// refuses to start on that platform. Calling the binary directly works everywhere.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

if (existsSync(".env")) process.loadEnvFile(".env");

const BINARIES = {
  "win32-x64": "chromadb-js-bindings-win32-x64-msvc",
  "darwin-arm64": "chromadb-js-bindings-darwin-arm64",
  "darwin-x64": "chromadb-js-bindings-darwin-x64",
  "linux-arm64": "chromadb-js-bindings-linux-arm64-gnu",
  "linux-x64": "chromadb-js-bindings-linux-x64-gnu",
};

const platform = `${process.platform}-${process.arch}`;
if (!BINARIES[platform]) {
  console.error(`No ChromaDB binary for ${platform}. Use Docker: docker run -p 8000:8000 chromadb/chroma`);
  process.exit(1);
}

const url = new URL(process.env.CHROMA_URL || "http://127.0.0.1:8000");
const dataPath = process.env.CHROMA_DATA_PATH || "./.chroma";
const require = createRequire(import.meta.url);
const binding = createRequire(require.resolve("chromadb"))(BINARIES[platform]);

// The server has no login, so it only listens on this machine.
binding.cli(["chroma", "run", "--path", dataPath, "--host", "127.0.0.1", "--port", url.port || "8000"]);
