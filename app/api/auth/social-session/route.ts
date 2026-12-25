import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";
import { sessionCookieName } from "@/lib/auth-cookie";
import { checkRateLimit, rateLimitResponse, requestRateKey } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const limit = checkRateLimit(requestRateKey(request, "auth:social-session"), 15, 15 * 60_000);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);
  try {
    const { token } = await request.json();
    if (!token || typeof token !== "string") {
      return NextResponse.json({ message: "Missing authentication token." }, { status: 400 });
    }
    const session = await getCloudHikeSession(token);
    const authUser = session?.user ?? session?.session?.user;
    if (!authUser?.email) {
      return NextResponse.json({ message: "Could not validate the social sign-in." }, { status: 401 });
    }

    await db.insert(users).values({
      authId: String(authUser.id),
      name: authUser.name ?? null,
      email: String(authUser.email).toLowerCase(),
    }).onConflictDoUpdate({
      target: users.email,
      set: { authId: String(authUser.id), name: authUser.name ?? undefined, updatedAt: new Date() },
    });

    const response = NextResponse.json({ ok: true });
    response.cookies.set(sessionCookieName, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return response;
  } catch (error) {
    console.error("Social session failed", error);
    return NextResponse.json({ message: "Social sign-in is temporarily unavailable." }, { status: 500 });
  }
}
