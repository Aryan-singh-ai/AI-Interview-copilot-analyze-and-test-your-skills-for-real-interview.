import { afterEach, describe, expect, test, vi } from "vitest";
import { createSessionToken, verifySessionToken } from "@/lib/auth/session";

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("session tokens", () => {
  test("a signed token returns its user", () => {
    expect(verifySessionToken(createSessionToken("user-1"))).toBe("user-1");
  });

  test("a plain user id is rejected", () => {
    expect(verifySessionToken("user-1")).toBeNull();
  });

  test("changing the user inside a token is rejected", () => {
    const [, expires, signature] = createSessionToken("user-1").split(".");
    const forged = [Buffer.from("user-2").toString("base64url"), expires, signature].join(".");
    expect(verifySessionToken(forged)).toBeNull();
  });

  test("extending the expiry is rejected", () => {
    const [user, expires, signature] = createSessionToken("user-1").split(".");
    expect(verifySessionToken([user, Number(expires) + 1000, signature].join("."))).toBeNull();
  });

  test("a token stops working after a week", () => {
    vi.useFakeTimers();
    const token = createSessionToken("user-1");
    vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000 + 1000);
    expect(verifySessionToken(token)).toBeNull();
  });

  test("a missing or short secret is refused", () => {
    vi.stubEnv("SESSION_SECRET", "short");
    expect(() => createSessionToken("user-1")).toThrow(/SESSION_SECRET/);
  });
});
