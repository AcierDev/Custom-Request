import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const root = new URL("../", import.meta.url);
const base = process.env.NEXT_PUBLIC_APP_BASE_PATH || "";
const mocks = new Map([
  ["next/navigation", `
    export const useRouter = () => ({});
    export const usePathname = () => globalThis.gate.path;
    export const useSearchParams = () => new URLSearchParams();
  `],
  ["@/lib/auth-context", "export const useAuth = () => globalThis.gate.auth"],
  ["@/lib/toast", "export const toast = {}"],
  ["@/components/StudioBrand", "export const StudioBrand = () => 'Everwood', StudioLoading = () => 'Opening'"],
  ["@/store/customStore", `
    export const useCustomStore = selector => selector(globalThis.gate.store);
    useCustomStore.getState = () => globalThis.gate.store;
  `],
]);
const stub = (source) => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
registerHooks({
  resolve(specifier, context, next) {
    if (mocks.has(specifier)) return stub(mocks.get(specifier));
    // Only the gate's state and effects are stepped by the test. Render
    // the real returned markup for each workspace status with React.
    if (specifier === "react" && context.parentURL?.endsWith("/AuthContextProvider.tsx")) {
      return stub(`
        export const useState = value => globalThis.gate.state(value);
        export const useEffect = effect => globalThis.gate.effects.push(effect);
      `);
    }
    if (specifier.startsWith("@/")) {
      return { url: new URL(specifier.slice(2) + ".ts", root).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".tsx")) return next(url, context);
    const filename = fileURLToPath(url);
    const { code } = transformSync(readFileSync(filename, "utf8"), {
      filename,
      jsc: {
        parser: { syntax: "typescript", tsx: true },
        transform: { react: { runtime: "automatic" } },
        target: "es2022",
      },
      module: { type: "es6" },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { AuthContextProvider } = await import("./AuthContextProvider.tsx");
const { prepareSignOut, fetchWorkspace, saveWorkspace } = await import("../lib/auth-context.tsx");
const profile = { id: "email-owner", email: "owner@example.test" };

test("only restored private editors mount, with recovery for blocked and expired sessions", async (t) => {
  t.after(() => { delete globalThis.gate; });
  const state = [];
  const gate = globalThis.gate = {
    auth: { user: profile, bindWorkspaceSave: (save) => { gate.save = save; } },
    store: {
      syncWithDatabase(auto, done) { assert.ok(auto); gate.complete = done; },
      async saveToDatabase(onlyIfDirty) { assert.equal(onlyIfDirty, true); return true; },
    },
    state(value) {
      const i = gate.index++;
      return [state[i] ?? value, (next) => { state[i] = next; }];
    },
  };
  function render(path) {
    gate.path = base + path;
    gate.index = 0;
    gate.effects = [];
    return renderToStaticMarkup(AuthContextProvider({ children: "Editor mounted" }));
  }
  for (const path of ["/sign-in", "/shared/design", "/shared-set/set", "/privacy-policy"]) {
    assert.match(render(path), /Editor mounted/);
    gate.effects.at(-1)();
    assert.equal(gate.complete, undefined);
  }
  assert.equal(render("/palette"), "Opening");
  const stop = gate.effects.at(-1)();
  gate.complete(false);
  assert.match(render("/palette"), /Try again.*Sign out/);
  assert.equal(gate.save, null);
  gate.auth.sessionExpired = true;
  assert.match(render("/palette"), /Sign in again/);
  gate.complete(true);
  const markup = render("/viewer");
  assert.match(markup, /Editor mounted.*Retry save/);
  assert.ok(markup.includes('href="' + base + '/sign-in?renew=1"'));
  assert.equal(await gate.save(), true);
  gate.auth.user = { id: "another" };
  assert.equal(render("/palette"), "Opening");
  stop();
  assert.equal(gate.save, null);
});

test("the client sends the previous revision and distinguishes stale, failed and expired saves", async (t) => {
  const data = { dataSyncVersion: 7 };
  const responses = [409, 500, 401, 200, 401];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.startsWith(base + "/api/user-data"));
    assert.equal(options.credentials, "same-origin");
    if (options.method === "POST") {
      assert.equal(JSON.parse(options.body).expectedRevision, 6);
    }
    return Response.json({ success: true, docId: "id" }, { status: responses.shift() });
  });
  assert.equal(await saveWorkspace(profile, data, 6), "conflict");
  assert.equal(await saveWorkspace(profile, data, 6), false);
  await assert.rejects(saveWorkspace(profile, data, 6), /Sign in again/);
  assert.equal(await saveWorkspace(profile, data, 6), true);
  await assert.rejects(fetchWorkspace(profile.id), /Sign in again/);
});

function mockBrowserOwner(t) {
  let owner = profile.id;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key) => key === "everwood_user" && owner ? JSON.stringify({ id: owner }) : null },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  });
  return (id) => { owner = id; };
}

test("an unsaved draft blocks sign-out, a failed restore can leave and only email sessions are deleted", async (t) => {
  const switchOwner = mockBrowserOwner(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(new Headers(options.headers).get("X-Everwood-User-Id"), profile.id);
    calls.push(options.method + " " + url);
    return Response.json({ success: true });
  });
  assert.equal(await prepareSignOut(profile.id, async () => false, false), false);
  assert.equal(await prepareSignOut(profile.id, null, true), true);
  for (const id of [undefined, "legacy", "google-profile"]) {
    switchOwner(id);
    assert.equal(await prepareSignOut(id, async () => true, false), true);
  }
  switchOwner(profile.id);
  assert.deepEqual(calls, []);
  assert.equal(await prepareSignOut(profile.id, async () => { calls.push("save"); return true; }, false), true);
  assert.deepEqual(calls, ["save", "DELETE " + base + "/api/auth/email/session"]);
  assert.equal(await prepareSignOut(profile.id, null, false), true);
  assert.equal(calls.length, 3);
});

test("a changed profile or cookie stops sign-out before another user's identity can be cleared", async (t) => {
  const switchOwner = mockBrowserOwner(t);
  const requests = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 409 }));
  const changed = { name: "SignOutOwnerChanged" };
  switchOwner("email-other");
  await assert.rejects(prepareSignOut(profile.id, null, false), changed);
  await assert.rejects(prepareSignOut(undefined, null, false), changed);
  switchOwner(profile.id);
  await assert.rejects(prepareSignOut(profile.id, async () => {
    switchOwner("email-other");
    return true;
  }, false), changed);
  assert.equal(requests.mock.callCount(), 0);
  switchOwner(profile.id);
  await assert.rejects(prepareSignOut(profile.id, null, false), changed);
  assert.equal(requests.mock.callCount(), 1);
  requests.mock.mockImplementation(async () => {
    switchOwner("email-other");
    return Response.json({ success: true });
  });
  await assert.rejects(prepareSignOut(profile.id, null, false), changed);
});
