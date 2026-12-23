"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function SocialCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("token");
    const socialError = params.get("error");
    history.replaceState(null, "", window.location.pathname);
    if (socialError) {
      setError("Google sign-in was not completed.");
      return;
    }
    if (!token) {
      setError("Google did not return a session.");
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
        return;
      }
      router.push("/dashboard");
      router.refresh();
    }).catch(() => setError("Social sign-in failed."));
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
          <p className="text-sm text-zinc-500">Completing secure sign-in…</p>
        )}
      </div>
    </main>
  );
}
