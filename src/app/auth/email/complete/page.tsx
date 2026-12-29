"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { appPath } from "@/lib/appPaths";
import { finishProviderSignIn } from "@/lib/studioNavigation";

export default function EmailAuthComplete() {
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function complete() {
      try {
        const response = await fetch(appPath("/api/auth/email/session"), {
          credentials: "same-origin",
          cache: "no-store",
          signal,
        });
        if (signal.aborted) return;
        if (response.status === 401) {
          setError("Your session has expired. Allow cookies and request a new email link.");
          return;
        }
        if (!response.ok) throw new Error();
        const { user } = await response.json();
        if (signal.aborted) return;
        if (user?.provider !== "email" || !user.id?.startsWith("email-") || !user.email) {
          throw new Error();
        }
        finishProviderSignIn(user);
      } catch {
        if (!signal.aborted) setError("We couldn’t finish signing you in. Check your connection and allow browser storage.");
      }
    }
    void complete();
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-7 text-center">
        {error ? (
          <>
            <h1 className="text-xl font-semibold text-white">Sign-in interrupted</h1>
            <p role="alert" className="mt-2 text-sm text-slate-300">{error}</p>
            <div className="mt-4 flex justify-center gap-4 text-sm text-sky-200">
              <button type="button" className="min-h-11" onClick={() => {
                setError(null);
                setAttempt((value) => value + 1);
              }}>Try again</button>
              <Link href="/sign-in" className="inline-flex min-h-11 items-center">Return to sign-in</Link>
            </div>
          </>
        ) : (
          <p role="status" className="flex items-center justify-center gap-3 text-sm text-slate-200">
            <Loader2 aria-hidden className="size-5 animate-spin" />
            Finishing sign-in…
          </p>
        )}
      </div>
    </div>
  );
}
