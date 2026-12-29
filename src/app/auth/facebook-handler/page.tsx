"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { finishProviderSignIn, readProviderProfile } from "@/lib/studioNavigation";
import { Loader2 } from "lucide-react";

// Create a separate client component that uses useSearchParams
function FacebookAuthHandlerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const token = searchParams.get("token");
    const error = searchParams.get("error");

    if (error) {
      console.error("Authentication error:", error);
      router.replace(`/sign-in?error=${encodeURIComponent(error)}`);
      return;
    }

    if (!token) {
      router.replace("/sign-in?error=no_token");
      return;
    }

    try {
      finishProviderSignIn(readProviderProfile(token));
    } catch (error) {
      console.error("Error processing authentication:", error);
      router.replace("/sign-in?error=processing");
    }
  }, [router, searchParams]);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-b from-background to-muted/30 dark:from-gray-950 dark:to-gray-900">
      <div className="text-center">
        <Loader2 className="h-12 w-12 animate-spin mx-auto mb-4 text-primary" />
        <h1 className="text-2xl font-bold mb-2">Completing Sign In</h1>
        <p className="text-muted-foreground">
          Please wait while we complete your authentication...
        </p>
      </div>
    </div>
  );
}

export default function FacebookAuthHandler() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-b from-background to-muted/30 dark:from-gray-950 dark:to-gray-900">
          <div className="text-center">
            <Loader2 className="h-12 w-12 animate-spin mx-auto mb-4 text-primary" />
            <h1 className="text-2xl font-bold mb-2">Loading</h1>
            <p className="text-muted-foreground">Please wait...</p>
          </div>
        </div>
      }
    >
      <FacebookAuthHandlerContent />
    </Suspense>
  );
}
