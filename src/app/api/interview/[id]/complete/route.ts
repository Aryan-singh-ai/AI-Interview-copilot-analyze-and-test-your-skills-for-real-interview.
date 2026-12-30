import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/errors";
import { requireUserId } from "@/lib/auth/session";
import { finishInterview } from "@/lib/interview/service";

type Context = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Context) {
  try {
    return NextResponse.json(await finishInterview(await requireUserId(), (await params).id));
  } catch (error) {
    return errorResponse(error, "Failed to finish interview");
  }
}
