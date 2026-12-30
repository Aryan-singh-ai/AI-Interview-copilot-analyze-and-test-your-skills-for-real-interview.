import { NextResponse } from "next/server";
import type { z } from "zod";

// An error whose message is safe and useful to show to the user.
export class ApiError extends Error {
  constructor(readonly status: number, message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

export function errorResponse(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status >= 500) console.error(fallback, error);
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(fallback, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

export async function parseJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const result = schema.safeParse(await req.json().catch(() => null));
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new ApiError(400, `Invalid request: ${[issue.path.join("."), issue.message].filter(Boolean).join(" - ")}`);
}
