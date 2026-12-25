"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function SocialCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const started = useRef(false);

  useEffect(() => {
    // In development React may replay effects. The first run removes the
    // provider fragment from history, so a second run would falsely report
    // that Google returned no session while the first request is still active.
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("token");
    const socialError = params.get("error");
    history.replaceState(null, "", window.location.pathname);
    if (socialError) {
      setError("Google sign-in was not completed.");
      setLoading(false);
      return;
    }
    if (!token) {
      setError("Google did not return a session.");
      setLoading(false);
      return;
    }

    fetch("/api/auth/social-session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    }).then(async (response) => {
      if (!response.ok) {
        const result = await response.json().catch(() => ({ message: "Social sign-in failed." }));
        setError(result.message);
        setLoading(false);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    }).catch(() => {
      setError("Social sign-in failed.");
      setLoading(false);
    });
  }, [router]);

  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f8f4] px-6 text-zinc-950">
      <div className="text-center">
        {error ? (
          <>
            <p className="text-lg font-semibold">Unable to sign in</p>
            <p className="mt-2 text-sm text-red-700">{error}</p>
            <a href="/sign-in" className="mt-5 inline-block text-sm font-semibold underline underline-offset-4">Back to sign in</a>
          </>
        ) : (
          <div role="status" aria-live="polite" className="flex flex-col items-center gap-4">
            <span aria-hidden="true" className="size-9 animate-spin rounded-full border-[3px] border-zinc-200 border-t-[#a7f33e]" />
            <p className="text-sm text-zinc-600">{loading ? "Completing secure sign-in…" : "Opening your dashboard…"}</p>
          </div>
        )}
      </div>
    </main>
  );
}
