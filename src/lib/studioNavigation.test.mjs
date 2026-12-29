import assert from "node:assert/strict";
import test from "node:test";
import {
  isPublicPage, studioDestination, readProviderProfile, readDestination, rememberDestination,
  takeDestination, finishProviderSignIn, finishSignOut,
} from "./studioNavigation.ts";

const basePath = process.env.NEXT_PUBLIC_APP_BASE_PATH || "";

test("a studio deep link retains its full query and fragment through sign-in", () => {
  for (const path of [
    "/palette?tab=extract", "/viewer?spec=ABC%2B123&room=0#camera", "/palette?share=one%26two",
    "/room-photo", "/profile", "/import", "/welcome",
  ]) {
    assert.equal(studioDestination(basePath + path), path);
    assert.equal(studioDestination(path), path);
  }
});

test("only supported in-app destinations may be resumed", () => {
  for (const raw of [null, "", "https://example.org", "//example.org", "/sign-in", "/viewer/../x", "javascript:alert(1)", "/api/user-data", "/auth/email/complete", "/not-a-route"]) {
    assert.equal(studioDestination(raw), null);
  }
});

test("a new visitor can read the policies and open public designs", () => {
  for (const path of ["/sign-in", "/mechitza", "/terms-of-service", "/privacy-policy",
    "/shared/abc", "/shared-set/abc/breakdown", "/auth/google-handler"]) {
    assert.equal(isPublicPage(basePath + path), true);
  }
  for (const path of ["/profile", "/palette", "/viewer", "/admin/palettes", "/unshared"]) {
    assert.equal(isPublicPage(basePath + path), false);
  }
});

test("the browser reads callback profiles containing non-ASCII names, percent signs and plus signs", () => {
  const profile = { id: "example", name: "Zoë בחינה 🌴", email: "t+100%@example.test" };
  const encoded = Buffer.from(JSON.stringify(profile)).toString("base64");
  assert.deepEqual(readProviderProfile(encoded), profile);
  assert.deepEqual(readProviderProfile(encoded.replaceAll("+", " ")), profile);
  assert.throws(() => readProviderProfile("broken"));
});

function mockStorage(t, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
}

test("sign-in can render and consume a return link once when storage is blocked", (t) => {
  const blocked = () => { throw new Error("storage disabled"); };
  mockStorage(t, { getItem: blocked, setItem: blocked, removeItem: blocked });
  assert.equal(readDestination(), null);
  rememberDestination(basePath + "/palette?tab=extract#photo");
  assert.equal(readDestination(), "/palette?tab=extract#photo");
  assert.equal(takeDestination(), "/palette?tab=extract#photo");
  assert.equal(takeDestination(), "/welcome");
});

test("provider completion and sign-out reload the right workspace without removing guest designs", (t) => {
  const storage = new Map([
    ["everwood_guest_mode", "true"],
    ["everwood_is_guest", "true"],
    ["everwood_guest_data", "existing guest design"],
  ]);
  const navigations = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { replace: (path) => navigations.push(path) } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete globalThis.window;
  });
  mockStorage(t, {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  });
  rememberDestination(basePath + "/palette?tab=saved");
  finishProviderSignIn({ id: "example", email: "test@example.invalid" });
  assert.equal(storage.has("everwood_guest_mode"), false);
  assert.equal(storage.has("everwood_is_guest"), false);
  assert.equal(JSON.parse(storage.get("everwood_user")).id, "example");
  assert.equal(readDestination(), null);
  rememberDestination("/profile");
  finishSignOut();
  assert.deepEqual(navigations, [basePath + "/palette?tab=saved", basePath + "/sign-in"]);
  assert.deepEqual([...storage], [["everwood_guest_data", "existing guest design"]]);
});
