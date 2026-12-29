import { appPath, stripAppBasePath } from "./appPaths.ts";

const RETURN_KEY = "everwood_redirect_after_signin";

// Email links once generated a fresh random ID for every sign-in. A
// verified address cannot prove ownership of those older workspaces.
export function isLegacyEmailProfile(profile?: { id: string; provider?: string } | null) {
  return profile?.provider === "email" && profile.id.startsWith("user-");
}

const STUDIO_ROUTES = new Set([
  "/viewer", "/palette", "/profile", "/welcome", "/import", "/room-photo", "/admin/palettes",
]);

export function isPublicPage(pathname: string) {
  const path = stripAppBasePath(pathname);
  return ["/", "/sign-in", "/mechitza", "/terms-of-service", "/privacy-policy", "/about", "/contact"].includes(path)
    || /^\/(?:shared|shared-set|auth|_[^/]*)(?:\/|$)/.test(path);
}

// This value can survive a provider round trip, an email link opened in a
// different tab or an older installation hosted under /custom.
export function studioDestination(raw: string | null): string | null {
  if (!raw || /[\\\u0000-\u001f]/.test(raw)) return null;
  const path = stripAppBasePath(raw);
  return STUDIO_ROUTES.has(path.split(/[?#]/, 1)[0]) ? path : null;
}

// Storage can be disabled or full. A deep link must not prevent sign-in
// from rendering, or cause us to reuse an older link after a failed write.
let transientDestination: string | null | undefined;

function storeDestination(destination: string | null) {
  try {
    if (destination) localStorage.setItem(RETURN_KEY, destination);
    else localStorage.removeItem(RETURN_KEY);
    transientDestination = undefined;
  } catch {
    transientDestination = destination;
  }
}

export function rememberDestination(path: string) {
  storeDestination(studioDestination(path));
}

export function readDestination() {
  if (transientDestination !== undefined) return transientDestination;
  try {
    return studioDestination(localStorage.getItem(RETURN_KEY));
  } catch {
    return null;
  }
}

export function takeDestination() {
  const path = readDestination();
  storeDestination(null);
  return path ?? "/welcome";
}

export function finishSignOut() {
  localStorage.removeItem("everwood_user");
  localStorage.removeItem("everwood_guest_mode");
  localStorage.removeItem("everwood_is_guest");
  storeDestination(null);
  // A router transition would keep the previous account's in-memory
  // designs and queued saves alive in the next guest workspace.
  window.location.replace(appPath("/sign-in"));
}

// The provider callbacks run in a mounted tab with the old auth context.
// Reload on completion so the destination restores the right workspace.
export function finishProviderSignIn(profile: { id: string; email?: string }) {
  if (!profile || typeof profile.id !== "string" || !profile.id) {
    throw new Error("Missing account identifier");
  }
  localStorage.setItem("everwood_user", JSON.stringify(profile));
  localStorage.removeItem("everwood_guest_mode");
  localStorage.removeItem("everwood_is_guest");
  window.location.replace(appPath(takeDestination()));
}

export function readProviderProfile(token: string) {
  // Legacy callback URLs used raw base64. URLSearchParams converts + to space.
  const bytes = Uint8Array.from(atob(token.replace(/ /g, "+")), (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
