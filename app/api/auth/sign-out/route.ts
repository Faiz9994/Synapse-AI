import { NextResponse } from "next/server";
import { authHeaders, authUrl } from "@/lib/cloudhike-auth";
import { getSessionToken, sessionCookieName } from "@/lib/auth-cookie";
import { checkRateLimit, rateLimitResponse, requestRateKey } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const limit = checkRateLimit(requestRateKey(request, "auth:sign-out"), 30, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);
  const token = await getSessionToken();
  if (token) {
    await fetch(`${authUrl}/sign-out`, {
      method: "POST",
      headers: { ...authHeaders(false), authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  }
  const response = NextResponse.redirect(new URL("/sign-in", requestUrl()));
  response.cookies.set(sessionCookieName, "", { path: "/", maxAge: 0 });
  return response;
}

function requestUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}
