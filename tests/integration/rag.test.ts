import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createUser } from "../helpers/app";
import { stubCount } from "../helpers/stubLLM";
import { prisma } from "@/lib/prisma";
import { deleteDocument, ingestDocument } from "@/lib/rag/ingest";
import { retrieveContext } from "@/lib/rag/retrieve";
import { countDocumentVectors } from "@/lib/rag/vectorStore";

afterEach(() => vi.unstubAllEnvs());

const resume = (marker = "") => `Jane Sample ${marker}\njane@example.com\n
Experience
Built a payment billing service with Node.js and PostgreSQL at Example Corp.

Education
Studied marine biology at Sample University.

Skills
Kubernetes, Terraform and Docker deployments.`;

const ingest = (userId: string, text: string, type: "RESUME" | "JOB_DESCRIPTION" = "RESUME") =>
  ingestDocument({ userId, type, filename: "cv.pdf", text });

describe("ingestion", () => {
  test("stores every chunk with its owner, type and position", async () => {
    const user = await createUser();
    const doc = await ingest(user.id, resume());
    expect(doc).toMatchObject({ status: "READY", chunkCount: 4, error: null });
    const { chunks } = await retrieveContext({ userId: user.id, query: "anything", topK: 10 });
    expect(chunks.map((c) => c.chunkIndex).sort()).toEqual([0, 1, 2, 3]);
    expect(chunks.every((c) => c.documentId === doc.id && c.documentType === "RESUME")).toBe(true);
  });

  test("contact details never reach the embedding API or the index", async () => {
    const user = await createUser();
    const marker = randomUUID();
    await ingest(user.id, `${resume()}\nEmail ${marker}@example.com`);
    expect((await stubCount(marker)).embedded).toBe(0);
    const { chunks } = await retrieveContext({ userId: user.id, query: "email", topK: 10 });
    expect(chunks.some((c) => c.text.includes("example.com"))).toBe(false);
  });

  test("uploading the same text again creates no new embeddings", async () => {
    const user = await createUser();
    const marker = randomUUID();
    const first = await ingest(user.id, resume(marker));
    const second = await ingest(user.id, resume(marker));
    expect(second.id).toBe(first.id);
    expect((await stubCount(marker)).embedded).toBe(1);
  });

  test("changing the chunk size rebuilds the index without leftovers", async () => {
    const user = await createUser();
    const doc = await ingest(user.id, resume());
    vi.stubEnv("RAG_CHUNK_SIZE", "100");
    vi.stubEnv("RAG_CHUNK_OVERLAP", "10");
    const again = await ingest(user.id, resume());
    expect(again.id).toBe(doc.id);
    expect(await countDocumentVectors(user.id, doc.id)).toBe(again.chunkCount);
  });

  test("changing the embedding model leaves no vectors behind on delete", async () => {
    const user = await createUser();
    const doc = await ingest(user.id, resume());
    vi.stubEnv("EMBEDDING_MODEL", "other/model");
    await ingest(user.id, resume());
    await deleteDocument(user.id, doc.id);
    expect(await countDocumentVectors(user.id, doc.id)).toBe(0);
    vi.unstubAllEnvs();
    expect(await countDocumentVectors(user.id, doc.id)).toBe(0);
  });

  test("replacing a document swaps its content under the same id", async () => {
    const user = await createUser();
    const doc = await ingest(user.id, resume());
    const updated = await ingestDocument({
      userId: user.id, type: "RESUME", filename: "new.pdf", documentId: doc.id,
      text: "Experience\nTrained dolphins for an aquarium show in Florida for six years.",
    });
    expect(updated).toMatchObject({ id: doc.id, filename: "new.pdf", chunkCount: 1 });
    const { chunks } = await retrieveContext({ userId: user.id, query: "Kubernetes", topK: 10 });
    expect(chunks.map((c) => c.text).join()).not.toContain("Kubernetes");
  });

  test.each([
    ["RATE_LIMIT", 503, /busy/i],
    ["FAIL_EMBEDDING", 502, /embedding/i],
  ])("%s from the embedding API is reported and recorded", async (trigger, status, message) => {
    vi.stubEnv("AI_MAX_RETRIES", "0");
    const user = await createUser();
    await expect(ingest(user.id, resume(trigger))).rejects.toMatchObject({ status, message: expect.stringMatching(message) });
    const [doc] = await prisma.document.findMany({ where: { userId: user.id } });
    expect(doc).toMatchObject({ status: "FAILED", chunkCount: 0 });
    expect(doc.error).toMatch(message);
  });

  test("a stopped ChromaDB gives an actionable error, and a retry succeeds", async () => {
    const user = await createUser();
    vi.stubEnv("CHROMA_URL", "http://127.0.0.1:1");
    await expect(ingest(user.id, resume())).rejects.toMatchObject({ status: 503, message: expect.stringMatching(/ChromaDB/) });
    vi.unstubAllEnvs();
    expect(await ingest(user.id, resume())).toMatchObject({ status: "READY", error: null });
  });
});

describe("retrieval", () => {
  test("returns the most relevant passage first, with scores", async () => {
    const user = await createUser();
    await ingest(user.id, resume());
    const { chunks, timings } = await retrieveContext({ userId: user.id, query: "Kubernetes Terraform Docker deployments", topK: 2 });
    expect(chunks).toHaveLength(2);
    expect(chunks[0].section).toBe("Skills");
    expect(chunks[0].score).toBeGreaterThan(chunks[1].score);
    expect(chunks[0].score).toBeLessThanOrEqual(1);
    expect(timings.embeddingMs).toBeGreaterThan(0);
    expect(timings.retrievalMs).toBeGreaterThan(0);
  });

  test("never returns another user's text, even when asked for their document", async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const secret = await ingest(alice.id, "Experience\nConfidential project Nightjar for a private bank in Zurich.");
    await ingest(bob.id, resume());
    const query = "Confidential project Nightjar private bank Zurich";
    const open = await retrieveContext({ userId: bob.id, query, topK: 50 });
    expect(open.chunks.length).toBeGreaterThan(0);
    expect(open.chunks.some((c) => c.text.includes("Nightjar"))).toBe(false);
    expect((await retrieveContext({ userId: bob.id, query, documentIds: [secret.id] })).chunks).toEqual([]);
  });

  test("can be limited to chosen documents, and an empty choice returns nothing", async () => {
    const user = await createUser();
    await ingest(user.id, resume());
    const job = await ingest(user.id, "Requirements\nFive years of Kubernetes and Terraform experience needed.", "JOB_DESCRIPTION");
    const { chunks } = await retrieveContext({ userId: user.id, query: "Kubernetes", documentIds: [job.id], topK: 10 });
    expect(chunks.map((c) => c.documentType)).toEqual(["JOB_DESCRIPTION"]);
    expect((await retrieveContext({ userId: user.id, query: "Kubernetes", documentIds: [] })).chunks).toEqual([]);
  });

  test("a user without documents gets no context", async () => {
    const user = await createUser();
    expect((await retrieveContext({ userId: user.id, query: "Kubernetes" })).chunks).toEqual([]);
  });
});

test("a user cannot delete another user's document", async () => {
  const [alice, bob] = await Promise.all([createUser(), createUser()]);
  const doc = await ingest(alice.id, resume());
  await expect(deleteDocument(bob.id, doc.id)).rejects.toMatchObject({ status: 404 });
  expect(await countDocumentVectors(alice.id, doc.id)).toBe(4);
});
