import { NextResponse } from "next/server";
import { authHeaders, authUrl } from "@/lib/cloudhike-auth";
import { getSessionToken, sessionCookieName } from "@/lib/auth-cookie";

export async function POST() {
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
