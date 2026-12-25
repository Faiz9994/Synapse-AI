import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authHeaders, authUrl } from "@/lib/cloudhike-auth";
import { sessionCookieName } from "@/lib/auth-cookie";
import { checkRateLimit, rateLimitResponse, requestRateKey } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const limit = checkRateLimit(requestRateKey(request, "auth:sign-up"), 4, 60 * 60_000);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);
  try {
    const body = await request.json();
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!name || !email || password.length < 8) {
      return NextResponse.json({ message: "Enter your name, a valid email, and a password of at least 8 characters." }, { status: 400 });
    }

    const response = await fetch(`${authUrl}/sign-up/email`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ name, email, password }),
    });
    const result = await response.json().catch(() => ({ message: "Authentication failed." }));

    if (!response.ok) {
      return NextResponse.json({ message: result.message ?? "Registration failed." }, { status: response.status });
    }

    const authResult = result.data ?? result;
    const authUser = authResult.user;
    if (!authUser?.id || !authUser?.email) {
      return NextResponse.json({ message: "The auth service did not return a valid account." }, { status: 502 });
    }

    // Some auth configurations create the account but withhold a session until
    // the user verifies their email. Do not claim sign-in succeeded or set an
    // invalid cookie in that case.
    if (!authResult.token) {
      return NextResponse.json({
        requiresEmailVerification: true,
        message: "Your account was created. Check your email and verify it before signing in.",
      });
    }

    await db.insert(users).values({
      authId: String(authUser.id),
      name: authUser.name ?? name,
      email: String(authUser.email ?? email).toLowerCase(),
    }).onConflictDoUpdate({
      target: users.email,
      set: {
        authId: String(authUser.id),
        name: authUser.name ?? name,
        updatedAt: new Date(),
      },
    });

    const nextResponse = NextResponse.json({ ok: true });
    nextResponse.cookies.set(sessionCookieName, authResult.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return nextResponse;
  } catch (error) {
    console.error("Sign-up failed", error);
    return NextResponse.json({ message: "Registration is temporarily unavailable." }, { status: 500 });
  }
}
