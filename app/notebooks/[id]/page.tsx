import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notebooks, users } from "@/db/schema";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";
import { NotebookWorkspace } from "@/components/notebook-workspace";

export default async function NotebookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  const token = await getSessionToken();
  if (!token || !Number.isInteger(id)) redirect("/sign-in");

  const session = await getCloudHikeSession(token);
  const authUser = session?.user ?? session?.session?.user;
  if (!authUser?.email) redirect("/sign-in");

  const [user] = await db.select().from(users).where(eq(users.email, String(authUser.email).toLowerCase())).limit(1);
  const [notebook] = user
    ? await db.select().from(notebooks).where(eq(notebooks.id, id)).limit(1)
    : [];
  if (!user || !notebook || notebook.userId !== user.id) redirect("/dashboard");

  return <NotebookWorkspace notebookId={notebook.id} notebookName={notebook.name} template={notebook.template} />;
}
