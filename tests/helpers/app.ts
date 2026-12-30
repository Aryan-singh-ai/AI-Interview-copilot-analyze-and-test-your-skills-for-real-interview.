import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createSessionToken } from "@/lib/auth/session";

// Route handlers read cookies from Next.js request scope, which tests must supply.
let jar: Record<string, string> = {};
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in jar ? { name, value: jar[name] } : undefined) }),
}));

export const setCookies = (cookies: Record<string, string>) => { jar = cookies; };
export const signOut = () => setCookies({});

export async function createUser() {
  const id = randomUUID();
  return prisma.user.create({ data: { id, clerkId: id, email: `${id}@example.test` } });
}

export async function signIn() {
  const user = await createUser();
  setCookies({ session: createSessionToken(user.id) });
  return user;
}

export const signInAs = (userId: string) => setCookies({ session: createSessionToken(userId) });

export const jsonRequest = (body: unknown) =>
  new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function formRequest(fields: Record<string, string | Blob>, method = "POST") {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "string") form.append(key, value);
    else form.append(key, value, "resume.pdf");
  }
  return new Request("http://localhost/api", { method, body: form });
}

export const pdfBlob = (buffer: Buffer) => new Blob([new Uint8Array(buffer)], { type: "application/pdf" });
export const routeContext = (id: string) => ({ params: Promise.resolve({ id }) });
