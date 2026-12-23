import { NextResponse } from "next/server";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";

export async function GET() {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ user: null });
  const session = await getCloudHikeSession(token);
  return NextResponse.json(session ?? { user: null });
}
