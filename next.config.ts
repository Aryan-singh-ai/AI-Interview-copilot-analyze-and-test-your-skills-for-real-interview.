import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Loaded with Node's own require instead of being bundled: pdf-parse reads its
  // worker from disk, and LangChain probes for optional packages at import time.
  serverExternalPackages: [
    "pdf-parse",
    "@langchain/core",
    "@langchain/langgraph",
    "@langchain/langgraph-checkpoint-sqlite",
    "@langchain/openai",
    "@langchain/textsplitters",
  ],
};

export default nextConfig;
