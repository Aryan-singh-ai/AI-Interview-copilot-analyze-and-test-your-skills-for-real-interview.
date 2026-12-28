import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { restoreInterview } from "@/lib/interview/service";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  try {
    return NextResponse.json(await restoreInterview(await requireUserId(), (await params).id));
  } catch (error) {
    return errorResponse(error, "Failed to restore interview");
  }
}
