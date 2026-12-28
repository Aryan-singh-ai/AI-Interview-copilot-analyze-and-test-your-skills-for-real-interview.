import { expect, test } from "vitest";
import { buildContext } from "@/lib/rag/context";
import type { RetrievedChunk } from "@/lib/rag/vectorStore";

const chunk = (id: string, text: string): RetrievedChunk => ({
  id, text, documentId: "d1", documentType: "RESUME", filename: "cv.pdf", section: "Skills", chunkIndex: 0, score: 0.8,
});

test("numbers each passage and lists matching sources", () => {
  const context = buildContext([chunk("a", "Node.js"), chunk("b", "Redis")]);
  expect(context.text).toContain("[1] Resume, Skills\nNode.js");
  expect(context.text).toContain("[2] Resume, Skills\nRedis");
  expect(context.sources.map((s) => [s.number, s.id])).toEqual([[1, "a"], [2, "b"]]);
});

test("says so when nothing was found", () => {
  const context = buildContext([]);
  expect(context.hasContext).toBe(false);
  expect(context.text).toMatch(/no relevant information/i);
});

test("stops at the size limit without cutting a passage", () => {
  const context = buildContext([chunk("a", "x".repeat(80)), chunk("b", "y".repeat(80))], 150);
  expect(context.sources.map((s) => s.id)).toEqual(["a"]);
  expect(context.text).not.toContain("y");
});
