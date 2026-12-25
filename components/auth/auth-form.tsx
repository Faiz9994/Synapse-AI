"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AuthFormProps = {
  mode: "sign-in" | "sign-up";
  authUrl: string;
  appUrl: string;
};

export function AuthForm({ mode, authUrl, appUrl }: AuthFormProps) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    };

    if (!payload.email || !payload.password || (mode === "sign-up" && (!payload.name || payload.password.length < 8))) {
      setError(mode === "sign-up" ? "Enter your name and use a password of at least 8 characters." : "Enter your email and password.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({ message: "Something went wrong." }));
      if (!response.ok) {
        setError(result.message ?? "Unable to continue.");
        setLoading(false);
        return;
      }
      if (result.requiresEmailVerification) {
        setNotice(result.message ?? "Check your email to verify your account before signing in.");
        setLoading(false);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Could not reach the sign-in service. Please try again.");
      setLoading(false);
    }
  }

  function googleSignIn() {
    const destination = `${appUrl.replace(/\/$/, "")}/auth/social-callback`;
    window.location.href = `${authUrl}/social/google?to=${encodeURIComponent(destination)}`;
  }

  const isSignUp = mode === "sign-up";

  return (
    <main className="min-h-screen bg-[#f7f8f4] text-zinc-950">
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.12fr)_560px]">
        <section className="relative hidden overflow-hidden bg-[#171a17] lg:flex lg:flex-col lg:justify-between">
          <div className="absolute inset-0 opacity-70 [background-image:radial-gradient(circle_at_20%_15%,rgba(196,241,119,.22),transparent_28%),radial-gradient(circle_at_85%_75%,rgba(251,191,36,.12),transparent_30%)]" />
          <div className="relative flex items-center gap-3 p-10 text-white">
            <div className="grid size-9 place-items-center rounded-xl bg-[#c7f36a] font-bold text-[#171a17]">N</div>
            <span className="text-lg font-semibold tracking-tight">Notebook AI</span>
          </div>
          <div className="relative max-w-xl px-16 pb-24">
            <p className="mb-5 text-sm font-medium uppercase tracking-[0.22em] text-[#c7f36a]">Think clearly</p>
            <h1 className="text-5xl font-semibold leading-[1.05] tracking-[-0.045em] text-white">
              One calm place for your most ambitious ideas.
            </h1>
            <p className="mt-7 max-w-md text-lg leading-8 text-zinc-300">
              Capture notes, connect ideas, and let AI help you move from first thought to finished work.
            </p>
          </div>
        </section>

        <section className="flex items-center justify-center px-6 py-12 sm:px-12">
          <div className="w-full max-w-[400px]">
            <Link href="/" className="mb-12 flex items-center gap-3 lg:hidden">
              <span className="grid size-9 place-items-center rounded-xl bg-zinc-950 font-bold text-[#c7f36a]">N</span>
              <span className="font-semibold">Notebook AI</span>
            </Link>
            <div className="mb-8">
              <p className="mb-2 text-sm font-medium text-emerald-700">{isSignUp ? "Create your account" : "Welcome back"}</p>
              <h2 className="text-3xl font-semibold tracking-tight">{isSignUp ? "Start writing" : "Sign in"}</h2>
              <p className="mt-2 text-sm text-zinc-500">
                {isSignUp ? "A smarter notebook is only a minute away." : "Continue to your notebooks and notes."}
              </p>
            </div>

            <Button type="button" variant="outline" onClick={googleSignIn} className="h-11 w-full rounded-xl border-zinc-300 bg-white text-sm font-medium hover:bg-zinc-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
                <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.5-.2-2.2H12v4.1h5.4a4.6 4.6 0 0 1-2 3v2.7h3.3c1.9-1.8 2.9-4.4 2.9-7.6Z"/>
                <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.4l-3.3-2.7c-.9.6-2.1 1-3.4 1a5.9 5.9 0 0 1-5.5-4.1H3.1v2.8A10 10 0 0 0 12 22Z"/>
                <path fill="#FBBC05" d="M6.5 13.8a6 6 0 0 1 0-3.6V7.4H3.1a10 10 0 0 0 0 9.2l3.4-2.8Z"/>
                <path fill="#EA4335" d="M12 6.1c1.5 0 2.8.5 3.9 1.5l2.9-2.9A9.7 9.7 0 0 0 12 2a10 10 0 0 0-8.9 5.4l3.4 2.8A5.9 5.9 0 0 1 12 6.1Z"/>
              </svg>
              Continue with Google
            </Button>

            <div className="my-6 flex items-center gap-3 text-xs text-zinc-400">
              <span className="h-px flex-1 bg-zinc-200" />or continue with email<span className="h-px flex-1 bg-zinc-200" />
            </div>

            <form onSubmit={submit} className="space-y-4">
              {isSignUp && (
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-sm font-medium">Name</Label>
                  <Input id="name" name="name" autoComplete="name" placeholder="Ada Lovelace" className="h-11 rounded-xl bg-white" />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-sm font-medium">Email</Label>
                <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" className="h-11 rounded-xl bg-white" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-sm font-medium">Password</Label>
                <Input id="password" name="password" type="password" autoComplete={isSignUp ? "new-password" : "current-password"} required minLength={8} placeholder="At least 8 characters" className="h-11 rounded-xl bg-white" />
              </div>
              {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              {notice && <p role="status" className="rounded-lg bg-lime-50 px-3 py-2 text-sm text-zinc-800">{notice}</p>}
              <Button type="submit" disabled={loading} className="h-11 w-full rounded-xl bg-zinc-950 text-sm font-semibold text-white hover:bg-zinc-800">
                {loading ? "Please wait…" : isSignUp ? "Create account" : "Sign in"}
              </Button>
            </form>

            <p className="mt-7 text-center text-sm text-zinc-500">
              {isSignUp ? "Already have an account?" : "New to Notebook AI?"}{" "}
              <Link href={isSignUp ? "/sign-in" : "/sign-up"} className="font-semibold text-zinc-950 underline underline-offset-4">
                {isSignUp ? "Sign in" : "Create account"}
              </Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
