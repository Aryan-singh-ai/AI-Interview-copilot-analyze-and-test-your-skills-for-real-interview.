import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/api/errors";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE = "session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7; // 1 week

function sign(payload: string): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters. See .env.example.");
  }
  return createHmac("sha256", secret).update(payload).digest();
}

// Format: <user id>.<expiry in ms>.<signature>
export function createSessionToken(userId: string): string {
  const payload = `${Buffer.from(userId).toString("base64url")}.${Date.now() + SESSION_SECONDS * 1000}`;
  return `${payload}.${sign(payload).toString("base64url")}`;
}

export function verifySessionToken(token: string): string | null {
  const [user, expires, signature, ...extra] = token.split(".");
  if (!user || !expires || !signature || extra.length > 0) return null;

  const expected = sign(`${user}.${expires}`);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  if (!(Number(expires) > Date.now())) return null;
  return Buffer.from(user, "base64url").toString();
}

export async function getSessionUserId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = token ? verifySessionToken(token) : null;
  if (!userId) return null;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  return user?.id ?? null;
}

export async function requireUserId(): Promise<string> {
  const userId = await getSessionUserId();
  if (!userId) throw new ApiError(401, "Unauthorized");
  return userId;
}
