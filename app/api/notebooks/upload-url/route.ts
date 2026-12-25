import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "@/db";
import { notebooks } from "@/db/schema";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { downloadUrl, uploadUrl } from "@/lib/s3";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const extensions: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
  "application/pdf": ["pdf"],
};

export async function POST(request: Request) {
  let identity;
  try {
    identity = await getAuthenticatedUser();
  } catch {
    return NextResponse.json({ message: "Authentication is temporarily unavailable." }, { status: 503 });
  }
  if (!identity) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ message: "Invalid upload request." }, { status: 400 });
  const isAsset = body.folder === "assets";
  if (body.folder !== undefined && body.folder !== "assets") {
    return NextResponse.json({ message: "Invalid upload destination." }, { status: 400 });
  }

  if (isAsset) {
    const notebookId = Number(body.notebookId);
    if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
      return NextResponse.json({ message: "A valid notebook is required for attachments." }, { status: 400 });
    }
    const [notebook] = await db.select({ id: notebooks.id, userId: notebooks.userId }).from(notebooks)
      .where(eq(notebooks.id, notebookId)).limit(1);
    if (!notebook || notebook.userId !== identity.user.id) {
      return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
    }
  }

  const contentType = String(body.type ?? "").toLowerCase();
  if (!isAsset && contentType === "application/pdf") {
    return NextResponse.json({ message: "Notebook covers must be JPG, PNG, WEBP, or GIF images." }, { status: 400 });
  }
  const name = String(body.name ?? "");
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  const size = Number(body.size);
  if (!extensions[contentType]?.includes(extension)) {
    return NextResponse.json({ message: "Choose a JPG, PNG, WEBP, GIF, or PDF file with a matching file extension." }, { status: 400 });
  }
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ message: "Uploads must be between 1 byte and 5 MB." }, { status: 413 });
  }

  const key = `${isAsset ? "notebook-assets" : "notebook-covers"}/${randomUUID()}.${extension === "jpeg" ? "jpg" : extension}`;
  try {
    return NextResponse.json({
      url: await uploadUrl(key, contentType, size),
      key,
      downloadUrl: isAsset ? await downloadUrl(key) : null,
    });
  } catch {
    return NextResponse.json({ message: "Storage is temporarily unavailable." }, { status: 503 });
  }
}
