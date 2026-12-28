import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { formRequest, jsonRequest, pdfBlob, routeContext, signIn, signInAs } from "../helpers/app";
import { makePdf } from "../helpers/pdf";
import { prisma } from "@/lib/prisma";
import { closeCheckpointer } from "@/lib/interview/checkpointer";
import { POST as analyzeResume } from "@/app/api/resume/analyze/route";
import { GET as listDocuments, POST as addDocument } from "@/app/api/documents/route";
import { POST as start } from "@/app/api/interview/start/route";
import { POST as generate } from "@/app/api/interview/generate/route";
import { POST as evaluate } from "@/app/api/interview/evaluate/route";
import { GET as restore } from "@/app/api/interview/[id]/route";
import { GET as interviews } from "@/app/api/interviews/route";

const RESUME = makePdf(["Jane Sample", "", "Experience", "Built a billing service in Node.js at Example Corp.", "", "Skills", "Redis and PostgreSQL"]);
const JOB = makePdf(["Requirements", "Kubernetes and Terraform experience for our backend platform team."]);

beforeEach(() => { vi.stubEnv("INTERVIEW_QUESTIONS", "2"); });
afterEach(() => vi.unstubAllEnvs());

const read = async (response: Response) => ({ status: response.status, ...(await response.json()) });

// The whole journey through the HTTP routes, in the order a candidate takes it.
test("from resume upload to final report, with a restart in between", async () => {
  const user = await signIn();

  // 1. Upload a resume
  const analysis = await read(await analyzeResume(formRequest({ resume: pdfBlob(RESUME) })));
  expect(analysis).toMatchObject({ status: 200, topRoles: expect.any(Array), document: { status: "READY" } });

  // 2. Provide a job description
  const { document: job } = await read(await addDocument(formRequest({ type: "JOB_DESCRIPTION", file: pdfBlob(JOB) })));

  // 3. Both are processed and indexed
  const { documents } = await read(await listDocuments());
  expect(documents).toHaveLength(2);
  expect(documents.every((d: { status: string; chunkCount: number }) => d.status === "READY" && d.chunkCount > 0)).toBe(true);

  // 4. Start an interview
  const { interviewId } = await read(await start(jsonRequest({ role: "Backend Developer", experience: "3", resumeId: analysis.document.id, jobId: job.id })));
  const next = async () => read(await generate(jsonRequest({ interviewId })));
  const answer = async (text: string) => read(await evaluate(jsonRequest({ interviewId, answer: text })));

  // 5 and 6. Passages are retrieved, and a question is asked about them
  const first = await next();
  expect(first).toMatchObject({ status: 200, question: "Tell me about Kubernetes.", isFollowUp: false });
  expect(first.sources[0]).toMatchObject({ documentType: "JOB_DESCRIPTION", section: "Requirements" });

  // 7 and 8. The answer is submitted and evaluated
  expect(await answer("VAGUE SCORE_4")).toMatchObject({ status: 200, score: 4 });

  // 9. A follow-up is asked
  const followUp = await next();
  expect(followUp).toMatchObject({ question: "Can you be more specific?", isFollowUp: true });

  // 10 and 11. The conversation is saved, and resumes after a restart and a new login
  closeCheckpointer();
  signInAs(user.id);
  expect(await read(await restore(jsonRequest({}), routeContext(interviewId)))).toMatchObject({
    phase: "AWAITING_ANSWER",
    turns: [{ answer: "VAGUE SCORE_4", evaluation: { score: 4 } }],
    question: { question: followUp.question },
  });
  expect(await answer("SCORE_8")).toMatchObject({ score: 8 });
  expect(await next()).toMatchObject({ isFollowUp: false, question: expect.not.stringContaining("Kubernetes") });
  expect(await answer("SCORE_9")).toMatchObject({ score: 9 });

  // 12. The final report is written and kept
  expect(await next()).toMatchObject({ state: "COMPLETED", report: { questionsAnswered: 3, overallScore: 7 } });
  const { interviews: [saved] } = await read(await interviews());
  expect(saved).toMatchObject({ id: interviewId, status: "COMPLETED", canResume: false, overallScore: 7, report: { questionsAnswered: 3 } });
  expect(saved.responses.map((response: { score: number }) => response.score)).toEqual([4, 8, 9]);
  expect(await prisma.response.count({ where: { interviewId } })).toBe(3);
});
