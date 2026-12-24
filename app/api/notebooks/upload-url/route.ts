import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { downloadUrl, uploadUrl } from "@/lib/s3";
import { getSessionToken } from "@/lib/auth-cookie";

export async function POST(request: Request) {
  if (!await getSessionToken()) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const contentType = String(body.type ?? "");
  const isCover = body.folder !== "assets";
  if (isCover && !/^image\/(jpeg|png|webp|gif)$/.test(contentType)) {
    return NextResponse.json({ message: "Choose a JPG, PNG, WEBP, or GIF image." }, { status: 400 });
  }
  if (!isCover && (!contentType.startsWith("image/") && contentType !== "application/pdf")) {
    return NextResponse.json({ message: "Choose an image or PDF file." }, { status: 400 });
  }

  const extension = contentType === "application/pdf" ? "pdf" : (contentType.split("/")[1] === "jpeg" ? "jpg" : contentType.split("/")[1]);
  const key = `${body.folder === "assets" ? "notebook-assets" : "notebook-covers"}/${randomUUID()}.${extension}`;
  try {
    return NextResponse.json({ url: await uploadUrl(key, contentType), key, downloadUrl: body.folder === "assets" ? await downloadUrl(key) : null });
  } catch (error) {
    console.error("Could not create upload URL", error);
    return NextResponse.json({ message: "Storage is temporarily unavailable." }, { status: 503 });
  }
}
