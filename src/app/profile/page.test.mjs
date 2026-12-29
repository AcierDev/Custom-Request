import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const src = fileURLToPath(new URL("../../", import.meta.url));
const mocks = new Map([
  ["next/link", 'export default "a"'],
  ["next/navigation", "export const useRouter = () => ({})"],
  ["@/lib/auth-context", "export const useAuth = () => globalThis.profileAuth"],
  ["@/lib/sandboxMode", "export const isSandboxMode = () => globalThis.profilePreview"],
  ["@/store/customStore", "export const useCustomStore = selector => selector(globalThis.profileStore)"],
]);

registerHooks({
  resolve(specifier, context, next) {
    if (mocks.has(specifier)) {
      return { url: "data:text/javascript," + encodeURIComponent(mocks.get(specifier)), shortCircuit: true };
    }
    const base = specifier.startsWith("@/")
      ? resolve(src, specifier.slice(2))
      : specifier.startsWith(".") && context.parentURL?.startsWith("file:")
        ? resolve(dirname(fileURLToPath(context.parentURL)), specifier)
        : null;
    if (base) {
      const file = [base, base + ".tsx", base + ".ts"].find(existsSync);
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith("file:") || !/\.tsx?$/.test(url)) return next(url, context);
    const filename = fileURLToPath(url);
    const result = transformSync(readFileSync(filename, "utf8"), {
      filename,
      jsc: {
        parser: { syntax: "typescript", tsx: filename.endsWith(".tsx") },
        transform: { react: { runtime: "automatic" } },
        target: "es2022",
      },
      module: { type: "es6" },
    });
    return { format: "module", source: result.code, shortCircuit: true };
  },
});

const { default: ProfilePage } = await import("./page.tsx");
const render = () => renderToStaticMarkup(createElement(ProfilePage));

test.beforeEach(() => {
  globalThis.profilePreview = false;
  globalThis.profileAuth = { user: null, isGuest: true, isLoading: false };
  globalThis.profileStore = {
    dimensions: { width: 32, height: 18 },
    selectedDesign: "Nevada",
    viewerVersions: [{}, {}],
    savedPalettes: [],
    autoSaveEnabled: true,
    lastSaved: Date.now(), // A hydration timestamp alone cannot prove a save.
  };
});

test("guests can reach the current viewer, saved library, editor and sign-in", () => {
  const html = render();
  for (const href of ["/viewer", "/palette?tab=saved", "/palette?tab=create", "/sign-in"]) {
    assert.ok(html.includes(`href="${href}"`), href);
  }
  assert.match(html, /Clearing site data/);
  assert.match(html, /No saved palettes yet/);
  assert.match(html, /Nevada/);
  assert.match(html, /32 × 18 squares/);
  assert.match(html, /2 viewer versions/);
  assert.match(html, /Save now/);
  assert.doesNotMatch(html, /Saved in this browser at|Last Saved|Sign out/);
});

test("account view uses the active palette branch and recent swatches", () => {
  globalThis.profileAuth = { user: { id: "test", email: "owner@example.test" }, isGuest: false };
  const palettes = ["A", "B", "C", "D"].map((name, index) => ({
    name,
    id: name,
    colors: [{ hex: "#abcdef" }],
    createdAt: "2026-01-0" + (index + 1),
  }));
  Object.assign(palettes[0], {
    lastOpenedAt: "2026-05-01",
    currentVersionId: "active",
    versions: [{ id: "active", viewerVersions: [{}] }, { id: "other" }],
  });
  Object.assign(globalThis.profileStore, { savedPalettes: palettes, editingPaletteId: "A" });
  const html = render();
  assert.match(html, /owner@example.test/);
  assert.match(html, /Sign out/);
  assert.match(html, /1 viewer version</);
  assert.match(html, /Saved palettes <span[^>]*>4<\/span>/);
  assert.deepEqual([...html.matchAll(/aria-label="Edit palette (.)"/g)].map((m) => m[1]), ["A", "D", "C"]);
  assert.doesNotMatch(html, /Edit Profile|Save changes|Account synced at|Guest designs/);
});

test("old email profiles warn about one-time IDs before sign-out", () => {
  const user = { id: "user-abc1234", provider: "email", email: "old@example.test" };
  globalThis.profileAuth = { user, isGuest: false };
  const old = render();
  assert.match(old, /Export your palettes/);
  assert.doesNotMatch(old, /same account on another device/);
  user.id = "email-renewable";
  assert.match(render(), /same account on another device/);
  assert.doesNotMatch(render(), /older email session/);
});

test("a sandbox preview cannot claim to have saved anything", () => {
  globalThis.profilePreview = true;
  const html = render();
  assert.match(html, /Saving is disabled/);
  assert.doesNotMatch(html, /Save now|Autosave in this session/);
});
