import { randomInt, timingSafeEqual } from "node:crypto";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;

type Store = {
  codes: Map<string, { code: string; expiresAt: number; attempts: number }>;
  sends: Map<string, number[]>;
};

// Kept in memory: codes are lost on restart, and this supports a single server process.
// Attached to globalThis so that every route bundle shares one store.
const globalForOtp = globalThis as unknown as { otpStore?: Store };
const store: Store = (globalForOtp.otpStore ??= { codes: new Map(), sends: new Map() });

export const createOtp = () => randomInt(0, 1_000_000).toString().padStart(6, "0");

// Counts a send, and refuses once an address has had too many. Without this,
// requesting new codes would give an attacker unlimited guesses.
export function canSendOtp(email: string): boolean {
  const since = Date.now() - SEND_WINDOW_MS;
  for (const [key, times] of store.sends) {
    if (times.every((time) => time <= since)) store.sends.delete(key);
  }
  const recent = (store.sends.get(email) ?? []).filter((time) => time > since);
  if (recent.length >= MAX_SENDS_PER_WINDOW) return false;
  store.sends.set(email, [...recent, Date.now()]);
  return true;
}

export function saveOtp(email: string, code: string) {
  store.codes.set(email, { code, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
}

export type OtpResult = "ok" | "missing" | "expired" | "invalid" | "locked";

export function verifyOtp(email: string, code: string): OtpResult {
  const entry = store.codes.get(email);
  if (!entry) return "missing";
  if (Date.now() > entry.expiresAt) {
    store.codes.delete(email);
    return "expired";
  }

  const expected = Buffer.from(entry.code);
  const actual = Buffer.from(code);
  if (actual.length === expected.length && timingSafeEqual(actual, expected)) {
    store.codes.delete(email);
    return "ok";
  }

  entry.attempts += 1;
  if (entry.attempts < MAX_ATTEMPTS) return "invalid";
  store.codes.delete(email);
  return "locked";
}
