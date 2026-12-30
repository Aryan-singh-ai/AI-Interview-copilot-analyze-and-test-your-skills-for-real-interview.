import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { canSendOtp, createOtp, saveOtp, verifyOtp } from "@/lib/otpStore";

afterEach(() => vi.useRealTimers());
const newEmail = () => `${randomUUID()}@example.test`;

test("codes have six digits", () => {
  for (let i = 0; i < 50; i++) expect(createOtp()).toMatch(/^\d{6}$/);
});

test("a correct code works once", () => {
  const email = newEmail();
  saveOtp(email, "123456");
  expect(verifyOtp(email, "123456")).toBe("ok");
  expect(verifyOtp(email, "123456")).toBe("missing");
});

test("the code is destroyed after five wrong guesses", () => {
  const email = newEmail();
  saveOtp(email, "123456");
  for (let i = 0; i < 4; i++) expect(verifyOtp(email, "000000")).toBe("invalid");
  expect(verifyOtp(email, "000000")).toBe("locked");
  expect(verifyOtp(email, "123456")).toBe("missing");
});

test("a code expires after ten minutes", () => {
  vi.useFakeTimers();
  const email = newEmail();
  saveOtp(email, "123456");
  vi.advanceTimersByTime(10 * 60 * 1000 + 1);
  expect(verifyOtp(email, "123456")).toBe("expired");
});

test("one address can request five codes an hour, so guesses cannot be refilled", () => {
  vi.useFakeTimers();
  const email = newEmail();
  for (let i = 0; i < 5; i++) expect(canSendOtp(email)).toBe(true);
  expect(canSendOtp(email)).toBe(false);
  expect(canSendOtp(newEmail())).toBe(true);
  vi.advanceTimersByTime(60 * 60 * 1000 + 1);
  expect(canSendOtp(email)).toBe(true);
});
