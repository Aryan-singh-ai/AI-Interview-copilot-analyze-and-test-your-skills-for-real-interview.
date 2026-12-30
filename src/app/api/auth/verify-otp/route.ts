import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, parseJson } from "@/lib/api/errors";
import { createSessionToken, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/auth/session";
import { verifyOtp } from "@/lib/otpStore";
import { prisma } from "@/lib/prisma";

const body = z.object({ email: z.string().trim(), otp: z.string().trim() });

const FAILURES = {
  missing: { status: 400, error: "No OTP found for this email" },
  expired: { status: 400, error: "OTP has expired" },
  invalid: { status: 400, error: "Invalid OTP" },
  locked: { status: 429, error: "Too many wrong attempts. Please request a new code." },
};

export async function POST(req: Request) {
  try {
    const { email: typedEmail, otp } = await parseJson(req, body);
    const email = typedEmail.toLowerCase();

    const result = verifyOtp(email, otp);
    if (result !== "ok") {
      const { status, error } = FAILURES[result];
      return NextResponse.json({ error }, { status });
    }

    // Accounts created before addresses were lowercased are matched as typed.
    const user =
      (await prisma.user.findUnique({ where: { email: typedEmail } })) ??
      (await prisma.user.upsert({
        where: { email },
        update: {},
        create: {
          email,
          clerkId: `otp_${email}`, // Placeholder since we bypassed Clerk
          name: email.split("@")[0],
        },
      }));

    const response = NextResponse.json({
      success: true,
      message: "OTP verified successfully",
      user: { id: user.id, email: user.email },
    });
    response.cookies.set(SESSION_COOKIE, createSessionToken(user.id), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_SECONDS,
      path: "/",
    });
    return response;
  } catch (error) {
    return errorResponse(error, "Failed to verify OTP");
  }
}
