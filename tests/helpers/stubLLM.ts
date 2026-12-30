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

// A crude judge: a sentence is supported if the sources contain it word for word.
function judgeFor(system: string, data: string) {
  const inside = (tag: string) => new RegExp(`<${tag}>\\n([\\s\\S]*)\\n</${tag}>`).exec(data)?.[1] ?? "";
  if (system.includes('"claims"')) {
    const claims = inside("response").split(/(?<=[.?!])\s+/).map((claim) => {
      const supported = (inside("candidate_sources") + inside("job_description")).includes(claim);
      return { claim, kind: "other", supported, quote: supported ? claim : "" };
    });
    return { claims };
  }
  if (system.includes('"relevance"')) return { relevance: 4, reason: "stub" };
}

function answerFor(system: string, data: string, invalid: boolean) {
  if (invalid) return {};
  const verdict = judgeFor(system, data);
  if (verdict) return verdict;
  if (system.includes('"topRoles"')) {
    return { topRoles: ["Backend Developer"], experienceYears: "3", experienceLevel: "Mid-Level", profileSummary: "Backend developer." };
  }
  if (system.includes('"projects"')) return { summary: "Backend developer.", skills: ["Redis"], projects: ["Billing service"] };
  if (system.includes('"requirements"')) return { summary: "Backend role.", requirements: ["Kubernetes"] };
  if (system.includes('"needsFollowUp"')) {
    const score = data.includes("SCORE_99") ? 99 : Number(/SCORE_(\d)\b/.exec(data)?.[1] ?? 7);
    return { score, strengths: ["clear"], weaknesses: ["short"], improvedAnswer: "Add detail.", needsFollowUp: data.includes("VAGUE") };
  }
  if (system.includes('"improvements"')) return { summary: "Solid interview.", strengths: ["clear"], improvements: ["add detail"] };
  if (system.includes("follow-up question")) return { question: "Can you be more specific?", hints: ["numbers"] };
  const topic = /<focus_topic>\n(.*)\n/.exec(data)?.[1] ?? "databases";
  return { question: `Tell me about ${topic}.`, hints: ["b-tree"], topic };
}

// A tiny OpenAI-compatible server. Text containing FAIL_EMBEDDING, RATE_LIMIT or
// FAIL_LLM triggers the matching error, and
// FAIL_ONCE-<id> or INVALID_ONCE-<id> does so for the first request only. GET /count reports embedded texts containing ?q=
export async function startStubLLM() {
  const embedded: string[] = [];
  const prompts: string[] = [];
  const seen = new Set<string>();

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
          texts: prompts.filter((t) => t.includes(q)),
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
      const once = (marker: string) => {
        const id = new RegExp(`${marker}-[\\w-]+`).exec(prompt)?.[0];
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      };
      if (body.model === "broken/model") return reply(400, { error: { message: "no such model" } });
      if (once("FAIL_ONCE")) return reply(400, { error: { message: "bad" } });
      const content = answerFor(body.messages[0].content, body.messages[1].content, once("INVALID_ONCE"));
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

export async function stubCount(q: string): Promise<{ embedded: number; prompts: number; texts: string[] }> {
  const url = new URL("/count", process.env.OPENAI_BASE_URL);
  url.searchParams.set("q", q);
  return (await fetch(url)).json();
}
