import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notebookPages, notebooks, pageElements, users } from "@/db/schema";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";
import { notebookSlug } from "@/lib/notebooks/url";
import { NotebookWorkspace } from "@/components/notebook-workspace";

export default async function NotebookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: routeKey } = await params;
  const token = await getSessionToken();
  if (!token) redirect("/sign-in");

  const session = await getCloudHikeSession(token);
  const authUser = session?.user ?? session?.session?.user;
  if (!authUser?.email) redirect("/sign-in");

  const email = String(authUser.email).toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const userNotebooks = user
    ? await db.select().from(notebooks).where(eq(notebooks.userId, user.id))
    : [];
  const notebook = userNotebooks.find((item) => notebookSlug(item.name) === notebookSlug(routeKey))
    ?? userNotebooks.find((item) => String(item.id) === routeKey);
  if (!user || !notebook) redirect("/dashboard");

  const pages = await db.select().from(notebookPages).where(eq(notebookPages.notebookId, notebook.id)).orderBy(notebookPages.position);
  const initialPages = [];
  for (const page of pages.length ? pages : []) {
    const elements = await db.select().from(pageElements).where(eq(pageElements.pageId, page.id)).orderBy(pageElements.zIndex);
    initialPages.push({
      id: page.id,
      template: page.template,
      elements: elements.map((element) => ({
        id: String(element.id),
        type: element.type,
        x: element.positionX,
        y: element.positionY,
        width: element.width,
        height: element.height,
        data: (element.data && typeof element.data === "object" ? element.data : {}) as Record<string, unknown>,
      })),
    });
  }
  if (!initialPages.length) initialPages.push({ id: 0, template: notebook.template, elements: [] });

  return (
    <NotebookWorkspace
      notebookId={notebook.id}
      notebookName={notebook.name}
      template={notebook.template}
      initialPages={initialPages}
    />
  );
}
