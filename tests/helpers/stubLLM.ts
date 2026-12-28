import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const DIMENSIONS = 256;

// Deterministic embedding: texts that share words point in similar directions.
export function wordVector(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().match(/[a-z]{3,}/g) ?? []) {
    let hash = 7;
    for (const char of word) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    vector[hash % DIMENSIONS] += 1;
  }
  const length = Math.hypot(...vector) || 1;
  return vector.map((v) => v / length);
}

// A tiny OpenAI-compatible server. Text containing FAIL_EMBEDDING, RATE_LIMIT or
// FAIL_LLM triggers the matching error. GET /count reports embedded texts containing ?q=
export async function startStubLLM() {
  const embedded: string[] = [];
  const prompts: string[] = [];

  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const url = new URL(req.url ?? "/", "http://stub");
      if (url.pathname === "/count") {
        const q = url.searchParams.get("q") ?? "";
        return reply(200, {
          embedded: embedded.filter((t) => t.includes(q)).length,
          prompts: prompts.filter((t) => t.includes(q)).length,
        });
      }

      const body = JSON.parse(raw);
      if (url.pathname.endsWith("/embeddings")) {
        const input: string[] = [body.input].flat();
        if (input.some((t) => t.includes("RATE_LIMIT"))) return reply(429, { error: { message: "slow down" } });
        if (input.some((t) => t.includes("FAIL_EMBEDDING"))) return reply(400, { error: { message: "bad" } });
        embedded.push(...input);
        return reply(200, {
          object: "list",
          model: body.model,
          data: input.map((t, index) => ({ object: "embedding", index, embedding: wordVector(t) })),
          usage: { prompt_tokens: 1, total_tokens: 1 },
        });
      }

      const prompt: string = body.messages.map((m: { content: string }) => m.content).join("\n");
      prompts.push(prompt);
      if (prompt.includes("FAIL_LLM")) return reply(400, { error: { message: "bad" } });
      const content = prompt.includes("evaluating a candidate")
        ? { score: 7, strengths: ["clear"], weaknesses: ["short"], improvedAnswer: "Add detail." }
        : prompt.includes("Resume Content")
          ? { topRoles: ["Backend Developer"], experienceYears: "3", experienceLevel: "Mid-Level", profileSummary: "Backend developer." }
          : { question: "What is an index?", hints: ["b-tree"] };
      reply(200, {
        id: "x",
        object: "chat.completion",
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(content) } }],
      });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}

export async function stubCount(q: string): Promise<{ embedded: number; prompts: number }> {
  const url = new URL("/count", process.env.OPENAI_BASE_URL);
  url.searchParams.set("q", q);
  return (await fetch(url)).json();
}
