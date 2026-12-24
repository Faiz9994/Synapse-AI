import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { uploadUrl } from "@/lib/s3";
import { getSessionToken } from "@/lib/auth-cookie";

export async function POST(request: Request) {
  if (!await getSessionToken()) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const contentType = String(body.type ?? "");
  if (!/^image\/(jpeg|png|webp|gif)$/.test(contentType)) {
    return NextResponse.json({ message: "Choose a JPG, PNG, WEBP, or GIF image." }, { status: 400 });
  }

  const extension = contentType.split("/")[1] === "jpeg" ? "jpg" : contentType.split("/")[1];
  const key = `notebook-covers/${randomUUID()}.${extension}`;
  try {
    return NextResponse.json({ url: await uploadUrl(key, contentType), key });
  } catch (error) {
    console.error("Could not create upload URL", error);
    return NextResponse.json({ message: "Storage is temporarily unavailable." }, { status: 503 });
  }
}
