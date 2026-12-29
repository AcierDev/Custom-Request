"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
  Suspense,
} from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { appPath, appUrl } from "@/lib/appPaths";
import { StudioLoading } from "@/components/StudioBrand";
import { toast } from "@/lib/toast";
import {
  finishProviderSignIn, finishSignOut, isPublicPage, rememberDestination, takeDestination,
} from "./studioNavigation.ts";

type User = {
  id: string;
  email: string;
  name?: string;
  image?: string;
  provider?: string;
};

type WorkspaceSave = () => Promise<boolean>;
type SaveResult = boolean | "conflict";
class ExpiredWorkspaceSession extends Error {}
class SignOutOwnerChanged extends Error {
  name = "SignOutOwnerChanged";
}
const CHANGED_OWNER_MESSAGE = "Your sign-in changed in another tab. Copy any edits, then reload this tab.";

function checkSignOutOwner(userId: string | undefined) {
  const stored = localStorage.getItem("everwood_user");
  let currentId: string | undefined;
  if (stored) {
    try {
      const id = JSON.parse(stored)?.id;
      if (typeof id === "string" && id) currentId = id;
    } catch {
      // Use the same fallback to a guest as initial profile loading.
    }
  }
  if (currentId !== userId) throw new SignOutOwnerChanged();
}

type AuthContextType = {
  user: User | null;
  isLoading: boolean;
  isGuest: boolean;
  signIn: (provider: string, email?: string) => Promise<void>;
  signOut: () => Promise<void>;
  initiateGoogleAuth: () => Promise<void>;
  handleGoogleCallback: (response: any) => Promise<void>;
  saveUserData: (data: unknown, expectedRevision: number) => Promise<SaveResult>;
  loadUserData: () => Promise<any | null>;
  continueAsGuest: () => void;
  bindWorkspaceSave: (save: WorkspaceSave | null) => void;
  sessionExpired: boolean;
  signOutError: string | null;
};

// Google OAuth configuration
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
const GOOGLE_REDIRECT_URI =
  process.env.NEXT_PUBLIC_GOOGLE_REDIRECT_URI ||
  (typeof window !== "undefined"
    ? appUrl("/api/auth/google/callback", window.location.origin)
    : "");

// Facebook OAuth configuration
const FACEBOOK_CLIENT_ID = process.env.NEXT_PUBLIC_FACEBOOK_CLIENT_ID || "";
const FACEBOOK_REDIRECT_URI =
  process.env.NEXT_PUBLIC_FACEBOOK_REDIRECT_URI ||
  (typeof window !== "undefined"
    ? appUrl("/api/auth/facebook/callback", window.location.origin)
    : "");

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Helper function to decode JWT token
const decodeJwtResponse = (token: string) => {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch (error) {
    console.error("Error decoding JWT:", error);
    return null;
  }
};

// Create a separate component that uses navigation hooks
function AuthProviderContent({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGuest, setIsGuest] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [exit, setExit] = useState<"idle" | "saving" | "leaving">("idle");
  const workspaceSave = useRef<WorkspaceSave | null>(null);
  const bindWorkspaceSave = useCallback((save: WorkspaceSave | null) => {
    workspaceSave.current = save;
  }, []);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const renewingOnEntry = useRef(pathname === "/sign-in" && searchParams?.get("renew") === "1");
  // Check if user is authenticated on initial load
  useEffect(() => {
    try {
      // Renewal uses a separate tab. Its sign-in form must remain available
      // even while the original tab keeps its expired profile and draft.
      if (renewingOnEntry.current) return;
      const storedUser = localStorage.getItem("everwood_user");
      const guest = localStorage.getItem("everwood_guest_mode") === "true" ||
        localStorage.getItem("everwood_is_guest") === "true";
      let profile: User | null = null;
      if (storedUser) {
        try {
          const parsed = JSON.parse(storedUser);
          if (typeof parsed?.id === "string" && parsed.id) profile = parsed;
        } catch {
          // An invalid profile should not hide a recoverable guest workspace.
        }
      }
      setUser(profile);
      setIsGuest(!profile && guest);
    } catch {
      // Storage-blocked visitors can still use public pages and see sign-in.
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isLoading || user || isGuest || isPublicPage(pathname)) return;
    rememberDestination(pathname + window.location.search + window.location.hash);
    router.replace("/sign-in");
  }, [user, isLoading, isGuest, pathname, router, searchParams]);

  const handleGoogleCallback = useCallback(async (response: any) => {
    setIsLoading(true);

    try {
      if (!response || !response.credential) {
        throw new Error("Invalid Google response");
      }

      // Decode the JWT token to get user info
      const payload = decodeJwtResponse(response.credential);

      if (!payload || !payload.email) {
        throw new Error("Invalid token payload");
      }

      const googleUser: User = {
        id: payload.sub,
        email: payload.email,
        name: payload.name,
        image: payload.picture,
        provider: "google",
      };

      finishProviderSignIn(googleUser);
    } catch (error) {
      console.error("Google callback error:", error);
      router.replace("/sign-in?error=processing");
      setIsLoading(false);
    }
  }, [router]);

  // Only the sign-in screen uses One Tap. Load the SDK when it is needed
  // and initialize after it arrives, including on a slow first connection.
  useEffect(() => {
    if (pathname !== "/sign-in" || isLoading || user || !GOOGLE_CLIENT_ID) return;
    let active = true;
    const initialize = () => {
      if (!active || !window.google?.accounts?.id) return;
      const identity = window.google.accounts.id;
      identity.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response: unknown) => { if (active) void handleGoogleCallback(response); },
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      identity.prompt(() => {});
    };

    const script = document.createElement("script");
    if (window.google?.accounts?.id) {
      initialize();
    } else {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = initialize;
      document.body.appendChild(script);
    }
    return () => {
      active = false;
      script.remove();
      window.google?.accounts?.id.cancel?.();
    };
  }, [pathname, user, isLoading, handleGoogleCallback]);

  const continueAsGuest = () => {
    localStorage.setItem("everwood_guest_mode", "true");
    localStorage.setItem("everwood_is_guest", "true");
    setIsGuest(true);
    setUser(null);
    router.replace(takeDestination());
  };

  const initiateGoogleAuth = async () => {
    setIsLoading(true);

    try {
      // For traditional OAuth flow (not One Tap)
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${GOOGLE_CLIENT_ID}&redirect_uri=${encodeURIComponent(
        GOOGLE_REDIRECT_URI
      )}&response_type=code&scope=email%20profile&prompt=select_account`;

      window.location.href = authUrl;
    } catch (error) {
      console.error("Google auth initiation error:", error);
      setIsLoading(false);
      throw error;
    }
  };

  const signIn = async (provider: string, email?: string) => {
    setIsLoading(true);

    try {
      switch (provider) {
        case "google":
          await initiateGoogleAuth();
          break;

        case "facebook":
          // Implement Facebook auth flow
          try {
            const authUrl = `https://www.facebook.com/v11.0/dialog/oauth?client_id=${FACEBOOK_CLIENT_ID}&redirect_uri=${encodeURIComponent(
              FACEBOOK_REDIRECT_URI
            )}&response_type=code&scope=email,public_profile`;

            window.location.href = authUrl;
          } catch (error) {
            console.error("Facebook auth error:", error);
            throw error;
          }
          break;

        case "email":
          if (!email) throw new Error("Email is required for email login");

          try {
            // Call our email authentication API to send a magic link
            const response = await fetch(appPath("/api/auth/email"), {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ email }),
            });

            const data = await response.json();

            if (!response.ok) {
              throw new Error(data.error || "Failed to send magic link");
            }

            return Promise.resolve();
          } catch (error) {
            console.error("Email auth error:", error);
            throw error;
          }

        default:
          throw new Error(`Unsupported auth provider: ${provider}`);
      }
    } catch (error) {
      console.error("Sign in error:", error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const signOut = async () => {
    if (exit !== "idle") return;
    setSignOutError(null);
    setExit("saving");
    try {
      const saved = await prepareSignOut(user?.id, workspaceSave.current, sessionExpired);
      if (saved) {
        setExit("leaving");
        return;
      }
      toast.error("Your changes couldn’t be saved. Your work is still open. Try saving before signing out.");
    } catch (cause) {
      const error = cause instanceof SignOutOwnerChanged ? CHANGED_OWNER_MESSAGE :
        "We couldn’t finish signing out. Check your connection and try again.";
      setSignOutError(error);
      toast.error(error);
    }
    setExit("idle");
  };

  // Unmount the palette's beforeunload guard first. A cancelled page exit
  // must never leave an active editor after its identity was removed.
  useEffect(() => {
    if (exit !== "leaving") return;
    try {
      checkSignOutOwner(user?.id);
      finishSignOut();
    } catch (cause) {
      setSignOutError(cause instanceof SignOutOwnerChanged ? CHANGED_OWNER_MESSAGE :
        "Allow browser storage and try signing out again.");
      setExit("idle");
    }
  }, [exit, user?.id]);

  const saveUserData = async (data: unknown, expectedRevision: number): Promise<SaveResult> => {
    if (!user) return false;
    try {
      const result = await saveWorkspace(user, data, expectedRevision);
      if (result === true) setSessionExpired(false);
      return result;
    } catch (cause) {
      if (cause instanceof ExpiredWorkspaceSession) setSessionExpired(true);
      return false;
    }
  };

  const loadUserData = async (): Promise<any | null> => {
    if (!user) return null;
    try {
      const data = await fetchWorkspace(user.id);
      setSessionExpired(false);
      return data;
    } catch (cause) {
      if (cause instanceof ExpiredWorkspaceSession) setSessionExpired(true);
      throw cause;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isGuest,
        signIn,
        signOut,
        initiateGoogleAuth,
        handleGoogleCallback,
        saveUserData,
        loadUserData,
        continueAsGuest,
        bindWorkspaceSave,
        sessionExpired,
        signOutError,
      }}
    >
      {/* A private page can consume its query parameters or start importing
          data on mount. Wait until the workspace identity is known first. */}
      {exit === "leaving" || (!user && !isGuest && !isPublicPage(pathname)) ? <StudioLoading /> : (
        <div className="contents" inert={exit === "saving"}>{children}</div>
      )}
      {exit === "saving" && (
        <div role="status" className="fixed inset-0 z-[1000] grid place-items-center bg-slate-950/75 text-sm text-white">
          Signing out…
        </div>
      )}
    </AuthContext.Provider>
  );
}

// No save callback is installed until the editor is restored. A failed
// initial read can still be left safely without creating a blank workspace.
export async function prepareSignOut(userId: string | undefined, save: WorkspaceSave | null, expired: boolean) {
  checkSignOutOwner(userId);
  if (save && !await save()) return false;
  checkSignOutOwner(userId);
  if (userId?.startsWith("email-") && (!expired || save)) {
    const response = await fetch(appPath("/api/auth/email/session"), {
      method: "DELETE", credentials: "same-origin", cache: "no-store",
      headers: { "X-Everwood-User-Id": userId },
    });
    if (response.status === 409) throw new SignOutOwnerChanged();
    if (!response.ok && response.status !== 401) throw new Error("Could not end the email session.");
    checkSignOutOwner(userId);
  }
  return true;
}

export async function saveWorkspace(user: User, data: unknown, expectedRevision: number): Promise<SaveResult> {
  const response = await fetch(appPath("/api/user-data"), {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: user.id, storeData: data, email: user.email, expectedRevision }),
  });
  if (response.status === 401) throw new ExpiredWorkspaceSession("Sign in again.");
  if (response.status === 409) return "conflict";
  if (!response.ok) return false;
  const result = await response.json();
  return result?.success === true && typeof result.docId === "string" && result.docId.length > 0;
}

// A failed restore is different from an account that has no saved data.
// Propagate errors so the store can retry without saving over existing work.
export async function fetchWorkspace(userId: string) {
  const response = await fetch(appPath("/api/user-data?userId=" + encodeURIComponent(userId)), {
    credentials: "same-origin", cache: "no-store",
  });
  if (response.status === 401) throw new ExpiredWorkspaceSession("Sign in again.");
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not load saved designs.");
  const workspace = (await response.json())?.data?.storeData;
  if (!workspace || typeof workspace !== "object" || Array.isArray(workspace)) {
    throw new Error("Received an incomplete workspace.");
  }
  return workspace;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <AuthProviderContent>{children}</AuthProviderContent>
    </Suspense>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  return context;
}

// Add TypeScript declaration for Google
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: any) => void;
          prompt: (callback: (notification: any) => void) => void;
          renderButton: (element: HTMLElement, options: any) => void;
          disableAutoSelect: () => void;
          cancel?: () => void;
        };
      };
    };
  }
}
