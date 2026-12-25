import { summarizeYoutube } from "@/lib/youtube";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let identity;
  try {
    identity = await getAuthenticatedUser();
  } catch {
    return Response.json({ error: "Authentication is temporarily unavailable." }, { status: 503 });
  }
  if (!identity) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const limit = checkRateLimit(`youtube:user:${identity.user.id}`, 8, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);

  const body = await request.json().catch(() => null) as { url?: unknown } | null;
  const url = String(body?.url ?? "").trim();
  if (!url) return Response.json({ error: "Paste a YouTube video URL first." }, { status: 400 });
  try {
    return Response.json(await summarizeYoutube(url));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not summarize this video." }, { status: 400 });
  }
}
