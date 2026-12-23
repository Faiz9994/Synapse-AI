import { redirect } from "next/navigation";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";

export default async function DashboardPage() {
  const token = await getSessionToken();
  if (!token) redirect("/sign-in");
  const session = await getCloudHikeSession(token);
  const user = session?.user ?? session?.session?.user;
  if (!user) redirect("/sign-in");

  return (
    <main className="min-h-screen bg-[#f7f8f4] text-zinc-950">
      <header className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-zinc-950 font-bold text-[#c7f36a]">N</span>
          <span className="font-semibold">Notebook AI</span>
        </div>
        <form action="/api/auth/sign-out" method="post">
          <button className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium">Sign out</button>
        </form>
      </header>
      <section className="mx-auto max-w-5xl px-6 py-16">
        <p className="text-sm font-medium text-emerald-700">Your workspace</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">Welcome, {user.name ?? user.email}</h1>
        <p className="mt-3 text-zinc-500">Your notebook workspace is ready.</p>
      </section>
    </main>
  );
}
