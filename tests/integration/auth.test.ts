import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createUser, jsonRequest, setCookies, signIn, signInAs, signOut } from "../helpers/app";
import { prisma } from "@/lib/prisma";

const sendMail = vi.hoisted(() => vi.fn());
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));

import { POST as sendOtp } from "@/app/api/auth/send-otp/route";
import { POST as verifyOtp } from "@/app/api/auth/verify-otp/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { POST as start } from "@/app/api/interview/start/route";
import { POST as generate } from "@/app/api/interview/generate/route";
import { POST as evaluate } from "@/app/api/interview/evaluate/route";
import { GET as interviews } from "@/app/api/interviews/route";

const newEmail = () => `${randomUUID()}@example.test`;
const emailedCode = () => /(\d{6})<\/span>/.exec(sendMail.mock.lastCall![0].html)![1];

beforeEach(() => { sendMail.mockReset().mockResolvedValue({}); signOut(); });

describe("login", () => {
  test("the emailed code signs the user in", async () => {
    const email = newEmail();
    expect((await sendOtp(jsonRequest({ email }))).status).toBe(200);
    const res = await verifyOtp(jsonRequest({ email, otp: emailedCode() }));
    expect(res.status).toBe(200);
    const cookie = /session=([^;]+)/.exec(res.headers.get("set-cookie")!)![1];
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    setCookies({ session: decodeURIComponent(cookie) });
    expect((await (await me()).json()).user.email).toBe(email);
  });

  test("no code is usable when the email fails to send", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    sendMail.mockRejectedValue(new Error("smtp down"));
    const email = newEmail();
    expect((await sendOtp(jsonRequest({ email }))).status).toBe(500);
    const res = await verifyOtp(jsonRequest({ email, otp: emailedCode() }));
    expect(res.status).toBe(400);
  });

  test("codes are not written to the log", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await sendOtp(jsonRequest({ email: newEmail() }));
    expect(log.mock.calls.flat().join(" ")).not.toContain(emailedCode());
    log.mockRestore();
  });

  test("guessing is stopped after five tries", async () => {
    const email = newEmail();
    await sendOtp(jsonRequest({ email }));
    const code = emailedCode();
    const wrong = code === "000000" ? "111111" : "000000";
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await verifyOtp(jsonRequest({ email, otp: wrong }))).status);
    expect(statuses).toEqual([400, 400, 400, 400, 429]);
    expect((await verifyOtp(jsonRequest({ email, otp: code }))).status).toBe(400);
  });

  test("an invalid email address is rejected", async () => {
    expect((await sendOtp(jsonRequest({ email: "nope" }))).status).toBe(400);
    expect(sendMail).not.toHaveBeenCalled();
  });

  test("signing out clears the session cookie", async () => {
    const res = await logout();
    expect(res.headers.get("set-cookie")).toMatch(/session=;.*(Max-Age=0|Expires=Thu, 01 Jan 1970)/i);
  });
});

describe("access control", () => {
  const body = { role: "Backend Developer", experience: "2", difficulty: "medium", question: "q", answer: "a" };

  test.each([["start", start], ["generate", generate], ["evaluate", evaluate]])("%s needs a login", async (_name, route) => {
    expect((await route(jsonRequest(body))).status).toBe(401);
  });

  test("a hand-written user id cookie is not a login", async () => {
    const user = await createUser();
    setCookies({ user_id: user.id, session: user.id });
    expect((await interviews()).status).toBe(401);
    expect((await start(jsonRequest(body))).status).toBe(401);
  });

  test("a session for a deleted user is not a login", async () => {
    signInAs(randomUUID());
    expect((await start(jsonRequest(body))).status).toBe(401);
  });

  test("one user cannot write to another user's interview", async () => {
    await signIn();
    const { interviewId } = await (await start(jsonRequest(body))).json();
    await signIn();
    expect((await evaluate(jsonRequest({ ...body, interviewId }))).status).toBe(404);
    expect(await prisma.response.count({ where: { interviewId } })).toBe(0);
  });

  test("one user cannot advance another user's interview", async () => {
    await signIn();
    const { interviewId } = await (await start(jsonRequest(body))).json();
    await signIn();
    expect((await generate(jsonRequest({ interviewId }))).status).toBe(404);
  });

  test("the owner's interview still works from start to history", async () => {
    await signIn();
    const { interviewId } = await (await start(jsonRequest(body))).json();
    expect((await (await generate(jsonRequest({ interviewId }))).json()).question).toBe("Tell me about databases.");
    expect((await (await evaluate(jsonRequest({ interviewId, answer: "a" }))).json()).score).toBe(7);
    const history = (await (await interviews()).json()).interviews;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id: interviewId, overallScore: 7 });
  });

  test("a wordy experience value from resume analysis is accepted", async () => {
    await signIn();
    const res = await start(jsonRequest({ ...body, experience: "approximately 3-4 years, plus internships" }));
    expect(res.status).toBe(200);
  });

  test("oversized answers are rejected before reaching the LLM", async () => {
    await signIn();
    expect((await evaluate(jsonRequest({ interviewId: "x", answer: "x".repeat(20_001) }))).status).toBe(400);
  });
});
