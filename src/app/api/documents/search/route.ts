import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, parseJson } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { retrieveContext } from "@/lib/rag/retrieve";

const body = z.object({
  query: z.string().trim().min(1).max(2000),
  documentIds: z.array(z.string()).max(50).optional(),
  topK: z.number().int().min(1).max(50).optional(),
});

// Semantic search over the signed-in user's own documents.
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    return NextResponse.json(await retrieveContext({ userId, ...(await parseJson(req, body)) }));
  } catch (error) {
    return errorResponse(error, "Failed to search documents");
  }
}
