import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { jsonRequest, routeContext, signIn, signInAs, signOut } from "../helpers/app";
import { stubCount } from "../helpers/stubLLM";
import { prisma } from "@/lib/prisma";
import { deleteDocument, ingestDocument } from "@/lib/rag/ingest";
import { closeCheckpointer, getCheckpointer } from "@/lib/interview/checkpointer";
import { POST as start } from "@/app/api/interview/start/route";
import { POST as generate } from "@/app/api/interview/generate/route";
import { POST as evaluate } from "@/app/api/interview/evaluate/route";
import { GET as restoreRoute } from "@/app/api/interview/[id]/route";
import { POST as completeRoute } from "@/app/api/interview/[id]/complete/route";
import { GET as interviews } from "@/app/api/interviews/route";

const RESUME = "Jane Sample\n\nExperience\nBuilt a billing service in Node.js at Example Corp.\n\nSkills\nRedis and PostgreSQL";
const JOB = "Requirements\nKubernetes and Terraform experience for our backend platform team.";
const restart = closeCheckpointer; // the next call reopens the file, as a new process would

beforeEach(() => { vi.stubEnv("AI_MAX_RETRIES", "0"); vi.stubEnv("INTERVIEW_QUESTIONS", "2"); vi.spyOn(console, "error").mockImplementation(() => {}); signOut(); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const read = async (res: Response) => ({ status: res.status, ...(await res.json()) });

async function begin(fields: Record<string, unknown> = {}) {
  const { interviewId } = await read(await start(jsonRequest({ role: "Backend Developer", experience: "3", difficulty: "medium", ...fields })));
  return {
    interviewId: interviewId as string,
    next: async (skip?: boolean) => read(await generate(jsonRequest({ interviewId, skip }))),
    answer: async (answer: string) => read(await evaluate(jsonRequest({ interviewId, answer }))),
    restore: async () => read(await restoreRoute(jsonRequest({}), routeContext(interviewId))),
    finish: async () => read(await completeRoute(jsonRequest({}), routeContext(interviewId))),
  };
}

const saved = async (interviewId: string) => (await getCheckpointer().getTuple({ configurable: { thread_id: interviewId } })) !== undefined;

describe("restoring an interview after a restart", () => {
  test("an open question can be answered", async () => {
    await signIn();
    const interview = await begin();
    const first = await interview.next();
    restart();
    expect(await interview.restore()).toMatchObject({ status: 200, phase: "AWAITING_ANSWER", role: "Backend Developer", turns: [], question: { question: first.question, questionNumber: 1 } });
    expect(await interview.answer("SCORE_8")).toMatchObject({ status: 200, score: 8 });
  });

  test("the conversation, follow-up and report carry on", async () => {
    const user = await signIn();
    const [resume, job] = await Promise.all([
      ingestDocument({ userId: user.id, type: "RESUME", filename: "cv.pdf", text: RESUME }),
      ingestDocument({ userId: user.id, type: "JOB_DESCRIPTION", filename: "job.pdf", text: JOB }),
    ]);
    const interview = await begin({ resumeId: resume.id, jobId: job.id });
    await interview.next();
    await interview.answer("VAGUE SCORE_4");
    restart();
    expect(await interview.restore()).toMatchObject({
      phase: "AWAITING_NEXT", question: null,
      turns: [{ question: "Tell me about Kubernetes.", answer: "VAGUE SCORE_4", isFollowUp: false, evaluation: { score: 4, strengths: ["clear"] } }],
    });
    expect(await interview.next()).toMatchObject({ question: "Can you be more specific?", isFollowUp: true });
    restart();
    await interview.answer("SCORE_8");
    restart();
    expect(await interview.next()).toMatchObject({ question: "Tell me about Billing service.", questionNumber: 3 });
    await interview.answer("SCORE_6");
    restart();
    expect(await interview.next()).toMatchObject({ state: "COMPLETED", report: { overallScore: 6, questionsAnswered: 3 } });
  });

  test("an answer whose evaluation failed is kept", async () => {
    await signIn();
    const interview = await begin();
    await interview.next();
    await interview.answer("SCORE_99");
    restart();
    expect(await interview.restore()).toMatchObject({ phase: "EVALUATION_FAILED", pendingAnswer: "SCORE_99", question: { questionNumber: 1 } });
    expect(await interview.answer("SCORE_5")).toMatchObject({ score: 5 });
  });

  test("an interview that never got its question can go on", async () => {
    await signIn();
    const interview = await begin({ role: `FAIL_ONCE-${randomUUID()}` });
    expect((await interview.restore()).phase).toBe("NEEDS_QUESTION");
    await interview.next();
    restart();
    expect((await interview.restore()).phase).toBe("NEEDS_QUESTION");
    expect(await interview.next()).toMatchObject({ status: 200, questionNumber: 1 });
  });

  test("a finished interview shows its report and conversation", async () => {
    await signIn();
    const interview = await begin();
    await interview.next();
    await interview.answer("SCORE_8");
    await interview.finish();
    restart();
    expect(await interview.restore()).toMatchObject({ phase: "COMPLETED", report: { overallScore: 8 }, turns: [{ answer: "SCORE_8", evaluation: { score: 8 } }] });
  });
});

describe("isolation", () => {
  test("another user cannot restore or finish an interview", async () => {
    await signIn();
    const interview = await begin();
    await interview.next();
    signOut();
    expect((await interview.restore()).status).toBe(401);
    expect((await interview.finish()).status).toBe(401);
    await signIn();
    expect((await interview.restore()).status).toBe(404);
    expect((await interview.finish()).status).toBe(404);
  });

  test("two interviews of one user keep separate conversations", async () => {
    await signIn();
    const [first, second] = [await begin(), await begin()];
    await first.next();
    await second.next();
    await first.answer("SCORE_8 first only");
    expect((await first.restore()).turns).toHaveLength(1);
    expect(await second.restore()).toMatchObject({ phase: "AWAITING_ANSWER", turns: [] });
  });
});

describe("finishing early", () => {
  test("reports on what was answered", async () => {
    await signIn();
    const interview = await begin();
    await interview.next();
    await interview.answer("SCORE_8");
    await interview.next();
    const done = await interview.finish();
    expect(done).toMatchObject({ status: 200, state: "COMPLETED", report: { overallScore: 8, questionsAnswered: 1 } });
    expect(await interview.finish()).toEqual(done);
  });

  test("works before the first question and after a failed evaluation", async () => {
    await signIn();
    const unstarted = await begin();
    expect(await unstarted.finish()).toMatchObject({ report: { overallScore: null, questionsAnswered: 0 } });
    const failed = await begin();
    await failed.next();
    await failed.answer("SCORE_99");
    expect(await failed.finish()).toMatchObject({ report: { questionsAnswered: 0 } });
  });
});

describe("what is stored", () => {
  test("resume text is not copied into checkpoints, and still reaches the evaluation", async () => {
    const user = await signIn();
    const secret = `Zephyr${randomUUID().slice(0, 8)}`;
    const resume = await ingestDocument({ userId: user.id, type: "RESUME", filename: "cv.pdf", text: `${RESUME}\nBilling service codename ${secret}` });
    const interview = await begin({ resumeId: resume.id });
    await interview.next();
    restart();
    await interview.answer("a");
    expect((await stubCount(secret)).texts.some((t) => t.includes("<answer>"))).toBe(true);
    closeCheckpointer(); // flushes the write-ahead log into the file
    expect(readFileSync(process.env.CHECKPOINT_DB_PATH!).includes(secret)).toBe(false);
  });

  test("an answer can be evaluated after its resume is deleted", async () => {
    const user = await signIn();
    const resume = await ingestDocument({ userId: user.id, type: "RESUME", filename: "cv.pdf", text: RESUME });
    const interview = await begin({ resumeId: resume.id });
    await interview.next();
    await deleteDocument(user.id, resume.id);
    const marker = randomUUID();
    expect(await interview.answer(marker)).toMatchObject({ status: 200 });
    expect((await stubCount(marker)).texts[0]).not.toContain("Example Corp");
  });

  test("checkpoints are removed once the report is saved", async () => {
    await signIn();
    const interview = await begin();
    await interview.next();
    expect(await saved(interview.interviewId)).toBe(true);
    await interview.finish();
    expect(await saved(interview.interviewId)).toBe(false);
  });

  test("the history says which interviews can be resumed", async () => {
    await signIn();
    const [open, done] = [await begin(), await begin()];
    await open.next();
    await done.next();
    await done.finish();
    const list = (await read(await interviews())).interviews;
    const canResume = (id: string) => list.find((i: { id: string }) => i.id === id).canResume;
    expect([canResume(open.interviewId), canResume(done.interviewId)]).toEqual([true, false]);
  });
});

describe("memory of earlier interviews", () => {
  test("weak topics come first next time, without repeating questions or answers", async () => {
    const user = await signIn();
    const marker = randomUUID();
    const role = `Developer ${marker}`;
    const [resume, job] = await Promise.all([
      ingestDocument({ userId: user.id, type: "RESUME", filename: "cv.pdf", text: RESUME }),
      ingestDocument({ userId: user.id, type: "JOB_DESCRIPTION", filename: "job.pdf", text: JOB }),
    ]);
    const first = await begin({ role, resumeId: resume.id, jobId: job.id });
    expect((await first.next()).topic).toBe("Kubernetes");
    await first.answer("SCORE_9 private-answer");
    expect((await first.next()).topic).toBe("Billing service");
    await first.answer("SCORE_3");
    await first.next();
    restart();

    const second = await begin({ role, resumeId: resume.id, jobId: job.id });
    expect((await second.next()).topic).toBe("Billing service");
    const prompt = (await stubCount(marker)).texts.filter((t) => t.includes("<previous_questions>")).at(-1)!;
    expect(prompt).toMatch(/<previous_questions>[^<]*Tell me about Kubernetes\./);
    expect(prompt).toMatch(/<earlier_interviews>[^<]*Needs work: Billing service/);
    expect(prompt).not.toContain("private-answer");
  });

  test("another user's history has no effect", async () => {
    const other = await signIn();
    const interview = await prisma.interview.create({ data: { userId: other.id, role: "x", interviewType: "Technical", difficulty: "medium" } });
    const question = `Other ${randomUUID()}`;
    await prisma.response.create({ data: { interviewId: interview.id, question, topic: "Redis", score: 1 } });
    await signIn();
    await (await begin()).next();
    expect((await stubCount(question)).prompts).toBe(0);
    signInAs(other.id);
    await (await begin()).next();
    expect((await stubCount(question)).prompts).toBe(1);
  });
});
