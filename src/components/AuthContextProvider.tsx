"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useCustomStore } from "@/store/customStore";
import { appPath } from "@/lib/appPaths";
import { isPublicPage } from "@/lib/studioNavigation";
import { StudioBrand, StudioLoading } from "@/components/StudioBrand";
import {
  DATA_SYNC_ROUTE_SCOPE,
  getDataSyncRouteScope,
} from "@/lib/dataSyncRoute";

export function AuthContextProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = useAuth();
  const pathname = usePathname();
  const shared = getDataSyncRouteScope(pathname) === DATA_SYNC_ROUTE_SCOPE.shared;
  const publicPage = isPublicPage(pathname);
  const owner = auth.user ? "user:" + auth.user.id : auth.isGuest ? "guest" : null;
  const [attempt, setAttempt] = useState(0);
  const [restored, setRestored] = useState<{
    owner: string;
    attempt: number;
    ready: boolean;
  } | null>(null);
  const syncWithDatabase = useCustomStore((state) => state.syncWithDatabase);
  const { bindWorkspaceSave } = auth;
  // Public entry points do not need the editor. Preserve an already-open
  // draft when visiting a public page such as Terms within the same tab.
  const syncOwner = shared || (publicPage && !(restored?.ready && restored.owner === owner))
    ? null : owner;

  // Make auth context available globally for the store to access
  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as any).__authContext = auth;
    }
  }, [auth]);

  useEffect(() => {
    if (!syncOwner) {
      setRestored(null);
      return;
    }
    const cleanup = syncWithDatabase(true, (ready) => {
      bindWorkspaceSave(ready ? () => useCustomStore.getState().saveToDatabase(true) : null);
      setRestored({ owner: syncOwner, attempt, ready });
    });
    return () => {
      bindWorkspaceSave(null);
      cleanup?.();
    };
  }, [syncOwner, attempt, syncWithDatabase, bindWorkspaceSave]);

  if (publicPage || shared) return <>{children}</>;
  if (!restored || restored.owner !== owner || restored.attempt !== attempt) return <StudioLoading />;
  if (restored.ready) return (
    <>
      {children}
      {auth.sessionExpired && (
        <aside role="alert" className="fixed inset-x-3 bottom-4 z-[100] mx-auto max-w-sm rounded-2xl border border-amber-200/25 bg-slate-900 px-4 pt-4 text-sm text-white shadow-xl">
          Your session expired. Sign in with the same email in a new tab, then save here.
          <div className="flex gap-5 text-sky-200">
            <a className="inline-flex min-h-11 items-center" href={appPath("/sign-in?renew=1")}
              target="_blank" rel="noopener noreferrer">Sign in again</a>
            <button className="min-h-11" type="button"
              onClick={() => void useCustomStore.getState().saveToDatabase()}>Retry save</button>
          </div>
        </aside>
      )}
    </>
  );

  return (
    <main className="grid min-h-dvh place-items-center bg-[#0c111b] p-5 text-white">
      <section className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#121a28] p-6 shadow-xl">
        <StudioBrand />
        <div role="alert">
          <h1 className="mt-5 text-xl font-semibold tracking-tight">
            {auth.sessionExpired ? "Your sign-in expired" : "We couldn’t open your designs"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            {auth.sessionExpired
              ? "Sign in again with the same email to reopen your workspace."
              : auth.isGuest
                ? "Check that this browser allows storage. Your existing guest data hasn’t been changed."
                : "Check your connection and try again. Your saved work hasn’t been changed."}
          </p>
          {auth.signOutError && <p className="mt-2 text-sm text-rose-200">{auth.signOutError}</p>}
        </div>
        <div className="mt-5 flex flex-wrap gap-3 text-sm font-medium">
          <button type="button" onClick={() => setAttempt((value) => value + 1)}
            className="min-h-11 rounded-xl bg-sky-200 px-5 text-slate-950 hover:bg-sky-100">
            Try again
          </button>
          <button type="button" onClick={auth.signOut}
            className="min-h-11 rounded-xl border border-white/15 px-5 hover:bg-white/10">
            {auth.sessionExpired ? "Sign in again" : auth.isGuest ? "Back to sign-in" : "Sign out"}
          </button>
        </div>
      </section>
    </main>
  );
}
