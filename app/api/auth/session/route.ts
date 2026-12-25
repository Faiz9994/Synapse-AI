import { NextResponse } from "next/server";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";
import { checkRateLimit, rateLimitResponse, requestRateKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limit = checkRateLimit(requestRateKey(request, "auth:session"), 60, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ user: null });
  const session = await getCloudHikeSession(token);
  return NextResponse.json(session ?? { user: null });
}
