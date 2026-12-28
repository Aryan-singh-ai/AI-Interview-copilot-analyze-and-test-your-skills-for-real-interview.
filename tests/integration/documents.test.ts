import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { formRequest, jsonRequest, pdfBlob, routeContext, signIn, signInAs, signOut } from "../helpers/app";
import { makePdf } from "../helpers/pdf";
import { stubCount } from "../helpers/stubLLM";
import { GET as list, POST as add } from "@/app/api/documents/route";
import { DELETE as remove, PUT as replace } from "@/app/api/documents/[id]/route";
import { POST as search } from "@/app/api/documents/search/route";
import { POST as analyze } from "@/app/api/resume/analyze/route";

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); signOut(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const JOB = "Requirements\nWe need a backend engineer who knows Kubernetes, Terraform and PostgreSQL well.";
const pdf = (marker = "") =>
  pdfBlob(makePdf([`Jane Sample ${marker}`, "Experience", "Built billing services in Node.js at Example Corp", "Skills", "PostgreSQL and Redis"]));

describe("documents API", () => {
  test("add, list, search and delete a pasted job description", async () => {
    await signIn();
    const created = await add(formRequest({ type: "JOB_DESCRIPTION", text: JOB }));
    expect(created.status).toBe(201);
    const { document } = await created.json();
    expect(document).toMatchObject({ type: "JOB_DESCRIPTION", status: "READY" });
    expect(document).not.toHaveProperty("contentHash");
    expect((await (await list()).json()).documents).toHaveLength(1);

    const found = await (await search(jsonRequest({ query: "Kubernetes" }))).json();
    expect(found.chunks[0]).toMatchObject({ documentId: document.id, section: "Requirements" });

    expect((await remove(new Request("http://localhost"), routeContext(document.id))).status).toBe(200);
    expect((await (await search(jsonRequest({ query: "Kubernetes" }))).json()).chunks).toEqual([]);
  });

  test("replaces a document in place", async () => {
    await signIn();
    const { document } = await (await add(formRequest({ type: "JOB_DESCRIPTION", text: JOB }))).json();
    const text = "Requirements\nWe need a pastry chef who can manage an entire bakery kitchen alone.";
    const res = await replace(formRequest({ text }, "PUT"), routeContext(document.id));
    expect((await res.json()).document.id).toBe(document.id);
    const { chunks } = await (await search(jsonRequest({ query: "Kubernetes" }))).json();
    expect(chunks.map((c: { text: string }) => c.text).join()).toContain("pastry");
  });

  test("other users cannot see, replace or delete it", async () => {
    await signIn();
    const { document } = await (await add(formRequest({ type: "JOB_DESCRIPTION", text: JOB }))).json();
    await signIn();
    expect((await (await list()).json()).documents).toEqual([]);
    expect((await remove(new Request("http://localhost"), routeContext(document.id))).status).toBe(404);
    expect((await replace(formRequest({ text: JOB }, "PUT"), routeContext(document.id))).status).toBe(404);
  });

  test("every route needs a login", async () => {
    const responses = await Promise.all([
      list(), add(formRequest({ type: "RESUME", text: JOB })), search(jsonRequest({ query: "x" })),
      remove(new Request("http://localhost"), routeContext("x")), replace(formRequest({ text: JOB }, "PUT"), routeContext("x")),
      analyze(formRequest({ resume: pdf() })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
  });

  test.each([
    ["an unknown type", { type: "SELFIE", text: JOB }, 400],
    ["no content", { type: "RESUME" }, 400],
    ["very short text", { type: "JOB_DESCRIPTION", text: "short" }, 422],
    ["very long text", { type: "JOB_DESCRIPTION", text: "word ".repeat(30_000) }, 413],
    ["a fake PDF", { type: "RESUME", file: new Blob(["not a pdf"]) }, 422],
    ["a huge file", { type: "RESUME", file: new Blob([new Uint8Array(6 * 1024 * 1024)]) }, 413],
  ])("rejects %s", async (_name, fields, status) => {
    await signIn();
    const res = await add(formRequest(fields as Record<string, string | Blob>));
    expect(res.status).toBe(status);
    expect((await res.json()).error).toEqual(expect.any(String));
  });
});

describe("resume analysis", () => {
  test("keeps its original response and also indexes the resume", async () => {
    await signIn();
    const res = await analyze(formRequest({ resume: pdf() }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ success: true, topRoles: ["Backend Developer"], experienceYears: "3", document: { status: "READY" } });
    const { chunks } = await (await search(jsonRequest({ query: "PostgreSQL Redis" }))).json();
    expect(chunks[0]).toMatchObject({ documentId: body.document.id, section: "Skills" });
  });

  test("the same resume is analysed once per user", async () => {
    const user = await signIn();
    const marker = randomUUID().replaceAll("-", "").replace(/\d/g, "x");
    const first = await (await analyze(formRequest({ resume: pdf(marker) }))).json();
    signInAs(user.id);
    const second = await (await analyze(formRequest({ resume: pdf(marker) }))).json();
    expect(second.topRoles).toEqual(first.topRoles);
    expect((await stubCount(marker)).prompts).toBe(1);
  });

  test("still returns the analysis when ChromaDB is down, and reports the indexing failure", async () => {
    await signIn();
    vi.stubEnv("CHROMA_URL", "http://127.0.0.1:1");
    const res = await analyze(formRequest({ resume: pdf() }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.topRoles).toEqual(["Backend Developer"]);
    expect(body.document).toMatchObject({ status: "FAILED", error: expect.stringMatching(/ChromaDB/) });
  });

  test("an LLM failure is an error, not an empty result", async () => {
    await signIn();
    vi.stubEnv("AI_MAX_RETRIES", "0");
    expect((await analyze(formRequest({ resume: pdf("FAIL_LLM") }))).status).toBe(502);
  });
});
