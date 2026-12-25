import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notebookPages, notebooks, pageElements, users } from "@/db/schema";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";

async function resolveAccess(id: number): Promise<{ notebook: typeof notebooks.$inferSelect; canEdit: true } | null> {
  const [notebook] = await db.select().from(notebooks).where(eq(notebooks.id, id)).limit(1);
  if (!notebook) return null;

  const token = await getSessionToken();
  if (!token) return null;
  const session = await getCloudHikeSession(token);
  const authUser = session?.user ?? session?.session?.user;
  if (!authUser?.email) return null;

  const email = String(authUser.email).toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) return null;

  if (notebook.userId !== user.id) return null;
  return { notebook, canEdit: true };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!await resolveAccess(id)) return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
  const pages = await db.select().from(notebookPages).where(eq(notebookPages.notebookId, id)).orderBy(asc(notebookPages.position));
  const result = [];
  for (const page of pages) {
    const elements = await db.select().from(pageElements).where(eq(pageElements.pageId, page.id)).orderBy(asc(pageElements.zIndex));
    result.push({ id: page.id, template: page.template, position: page.position, elements });
  }
  return NextResponse.json({ pages: result });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  const access = await resolveAccess(id);
  if (!access) return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
  if (!access.canEdit) return NextResponse.json({ message: "This notebook is read-only." }, { status: 403 });

  const body = await request.json();
  if (!Array.isArray(body.pages)) return NextResponse.json({ message: "Invalid page data." }, { status: 400 });

  await db.transaction(async (tx) => {
    await tx.delete(notebookPages).where(eq(notebookPages.notebookId, id));
    for (let position = 0; position < body.pages.length; position++) {
      const incoming = body.pages[position];
      const [page] = await tx.insert(notebookPages).values({
        notebookId: id,
        position,
        template: typeof incoming.template === "string" ? incoming.template : "Blank",
      }).returning();
      if (Array.isArray(incoming.elements)) {
        for (let zIndex = 0; zIndex < incoming.elements.length; zIndex++) {
          const element = incoming.elements[zIndex];
          await tx.insert(pageElements).values({
            pageId: page.id,
            type: String(element.type ?? "text"),
            data: element.data ?? {},
            positionX: Number(element.x ?? 0),
            positionY: Number(element.y ?? 0),
            width: Number(element.width ?? 160),
            height: Number(element.height ?? 80),
            zIndex,
          });
        }
      }
    }
  });
  return NextResponse.json({ ok: true });
}
