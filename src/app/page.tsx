"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { StudioLoading } from "@/components/StudioBrand";

export default function Home() {
  const { user, isLoading, isGuest } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    router.replace(user || isGuest ? "/viewer" : "/sign-in");
  }, [user, isLoading, isGuest, router]);

  return <StudioLoading />;
}
