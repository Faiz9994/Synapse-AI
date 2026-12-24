import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notebookPages, notebooks, users } from "@/db/schema";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";

export async function POST(request: Request) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const session = await getCloudHikeSession(token);
  const authUser = session?.user ?? session?.session?.user;
  if (!authUser?.email) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const name = String(body.name ?? "").trim();
  const template = String(body.template ?? "").trim();
  if (!name || name.length > 80) {
    return NextResponse.json({ message: "Notebook name must be between 1 and 80 characters." }, { status: 400 });
  }
  if (!template) return NextResponse.json({ message: "Select a page template." }, { status: 400 });

  const [user] = await db.select().from(users).where(eq(users.email, String(authUser.email).toLowerCase())).limit(1);
  if (!user) return NextResponse.json({ message: "User profile not found." }, { status: 404 });

  const coverKey = typeof body.coverKey === "string" && body.coverKey.startsWith("notebook-covers/")
    ? body.coverKey
    : null;
  const coverUrl = typeof body.coverUrl === "string" && body.coverUrl.startsWith("preset:")
    ? body.coverUrl
    : null;

  const [notebook] = await db.insert(notebooks).values({
    userId: user.id,
    name,
    template,
    coverKey,
    coverUrl,
  }).returning();
  await db.insert(notebookPages).values({ notebookId: notebook.id, position: 0, template });

  return NextResponse.json({ notebook }, { status: 201 });
}
