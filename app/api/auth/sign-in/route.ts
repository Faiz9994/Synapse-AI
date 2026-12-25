import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authHeaders, authUrl } from "@/lib/cloudhike-auth";
import { sessionCookieName } from "@/lib/auth-cookie";
import { checkRateLimit, rateLimitResponse, requestRateKey } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const limit = checkRateLimit(requestRateKey(request, "auth:sign-in"), 8, 15 * 60_000);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);
  try {
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!email || !password) {
      return NextResponse.json({ message: "Email and password are required." }, { status: 400 });
    }

    const response = await fetch(`${authUrl}/sign-in/email`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email, password }),
    });
    const result = await response.json().catch(() => ({ message: "Authentication failed." }));
    if (!response.ok) {
      return NextResponse.json({ message: result.message ?? "Sign-in failed." }, { status: response.status });
    }

    const authResult = result.data ?? result;
    const authUser = authResult.user;
    if (!authUser?.id || !authUser?.email || !authResult.token) {
      return NextResponse.json({ message: "Sign-in did not return a valid session. Check your email and password, and verify your email if required." }, { status: 401 });
    }
    await db.insert(users).values({
      authId: String(authUser.id),
      name: authUser.name ?? null,
      email: String(authUser.email ?? email).toLowerCase(),
    }).onConflictDoUpdate({
      target: users.email,
      set: { authId: String(authUser.id), name: authUser.name ?? undefined, updatedAt: new Date() },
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
    console.error("Sign-in failed", error);
    return NextResponse.json({ message: "Sign-in is temporarily unavailable." }, { status: 500 });
  }
}
