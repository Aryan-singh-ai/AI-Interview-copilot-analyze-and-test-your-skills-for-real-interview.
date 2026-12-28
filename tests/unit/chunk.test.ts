import { expect, test } from "vitest";
import { chunkDocument } from "@/lib/rag/chunk";

const options = { chunkSize: 200, chunkOverlap: 40 };

test("splits at resume headings and labels each chunk with its section", async () => {
  const chunks = await chunkDocument("Jane Sample\nBackend developer\n\nEXPERIENCE\nBuilt billing.\n\nTechnical Skills:\nNode.js, Redis", options);
  expect(chunks.map((c) => c.section)).toEqual(["General", "Experience", "Technical Skills"]);
  expect(chunks[1].text).toBe("Experience\nBuilt billing.");
});

test("a sentence that starts with a heading word is not a heading", async () => {
  const chunks = await chunkDocument("Experience with Node.js is required for this position.", options);
  expect(chunks).toEqual([{ index: 0, section: "General", text: "Experience with Node.js is required for this position." }]);
});

test("long sections are split with overlap, in order, repeating the heading", async () => {
  const sentences = Array.from({ length: 20 }, (_, i) => `Sentence number ${i} about services.`);
  const chunks = await chunkDocument(`Experience\n${sentences.join(" ")}`, options);
  expect(chunks.length).toBeGreaterThan(3);
  expect(chunks.map((c) => c.index)).toEqual(chunks.map((_, i) => i));
  for (const chunk of chunks) {
    expect(chunk.text.startsWith("Experience\n")).toBe(true);
    expect(chunk.text.length).toBeLessThanOrEqual(200);
  }
  for (const sentence of sentences) expect(chunks.some((c) => c.text.includes(sentence))).toBe(true);
  const tail = chunks[0].text.slice(-20);
  expect(chunks[1].text).toContain(tail);
});

test("empty text gives no chunks", async () => {
  expect(await chunkDocument("  \n ", options)).toEqual([]);
});
