import { redirect } from "next/navigation";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";
import { NotebookShelf } from "@/components/notebook-shelf";
import { db } from "@/db";
import { notebooks, users } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { downloadUrl } from "@/lib/s3";

export default async function DashboardPage() {
  const token = await getSessionToken();
  if (!token) redirect("/sign-in");
  const session = await getCloudHikeSession(token);
  const user = session?.user ?? session?.session?.user;
  if (!user) redirect("/sign-in");

  const name = String(user.name ?? user.email?.split("@")[0] ?? "there");
  const [profile] = await db.select().from(users).where(eq(users.email, String(user.email).toLowerCase())).limit(1);
  const userNotebooks = profile
    ? await db.select().from(notebooks).where(eq(notebooks.userId, profile.id)).orderBy(desc(notebooks.createdAt))
    : [];
  const shelfNotebooks = await Promise.all(userNotebooks.map(async (notebook) => ({
    id: notebook.id,
    name: notebook.name,
    template: notebook.template,
    coverUrl: notebook.coverKey ? await downloadUrl(notebook.coverKey).catch(() => null) : notebook.coverUrl,
  })));

  return (
    <NotebookShelf
      name={name}
      email={String(user.email ?? "")}
      notebooks={shelfNotebooks}
    />
  );
}
