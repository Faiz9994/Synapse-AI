import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { db } from "@/db";
import { notebooks, users } from "@/db/schema";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";
import { s3, storageBucket } from "@/lib/s3";

async function ownedNotebook(id: number) {
  const token = await getSessionToken();
  if (!token) return null;
  const session = await getCloudHikeSession(token);
  const authUser = session?.user ?? session?.session?.user;
  if (!authUser?.email) return null;
  const [user] = await db.select().from(users).where(eq(users.email, String(authUser.email).toLowerCase())).limit(1);
  if (!user) return null;
  const [notebook] = await db.select().from(notebooks).where(eq(notebooks.id, id)).limit(1);
  if (!notebook || notebook.userId !== user.id) return null;
  return notebook;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id) || !await ownedNotebook(id)) {
    return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
  }
  const body = await request.json();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) {
    return NextResponse.json({ message: "Notebook name must be between 1 and 80 characters." }, { status: 400 });
  }
  const [notebook] = await db.update(notebooks).set({ name, updatedAt: new Date() }).where(eq(notebooks.id, id)).returning();
  return NextResponse.json({ notebook });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  const notebook = await ownedNotebook(id);
  if (!Number.isInteger(id) || !notebook) {
    return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
  }
  await db.delete(notebooks).where(eq(notebooks.id, id));
  if (notebook.coverKey) {
    await s3.send(new DeleteObjectCommand({ Bucket: storageBucket, Key: notebook.coverKey })).catch((error) => {
      console.error("Could not delete notebook cover", error);
    });
  }
  return NextResponse.json({ ok: true });
}
