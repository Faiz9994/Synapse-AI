import { redirect } from "next/navigation";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";
import { NotebookShelf } from "@/components/notebook-shelf";

export default async function DashboardPage() {
  const token = await getSessionToken();
  if (!token) redirect("/sign-in");
  const session = await getCloudHikeSession(token);
  const user = session?.user ?? session?.session?.user;
  if (!user) redirect("/sign-in");

  const name = String(user.name ?? user.email?.split("@")[0] ?? "there");
  return <NotebookShelf name={name} email={String(user.email ?? "")} />;
}
