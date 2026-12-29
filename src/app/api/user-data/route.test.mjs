import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const modules = new Map([
  ["next/server", "export const NextRequest = Request, NextResponse = Response"],
  ["@/lib/emailIdentity", "export const getEmailSession = request => request.profile"],
  ["@/lib/userDataService", `
    export const getUserData = id => globalThis.testWorkspaces.read(id);
    export const saveUserData = (...args) => globalThis.testWorkspaces.write(...args);
  `],
]);
registerHooks({
  resolve(specifier, context, next) {
    if (!modules.has(specifier)) return next(specifier, context);
    return { url: "data:text/javascript," + encodeURIComponent(modules.get(specifier)), shortCircuit: true };
  },
});
const { GET, POST } = await import("./route.ts");
const profile = { id: "email-account", email: "owner@example.test" };
const storeData = { dimensions: { width: 12, height: 6 }, dataSyncVersion: 5 };
const get = (userId, profile) => GET({ nextUrl: { searchParams: new URLSearchParams({ userId }) }, profile });
const save = (userId, profile, values = {}) => POST({
  profile,
  json: async () => ({ userId, email: "client@example.test", expectedRevision: 4, storeData, ...values }),
});
let reads, writes;
test.beforeEach(() => {
  reads = [];
  writes = [];
  globalThis.testWorkspaces = {
    read(id) { reads.push(id); return { userId: id, storeData }; },
    write(...args) { writes.push(args); return "document"; },
  };
});
test.after(() => { delete globalThis.testWorkspaces; });

test("email workspaces require a live matching session before all reads and writes", async () => {
  for (const session of [null, { ...profile, id: "email-other" }]) {
    assert.equal((await get(profile.id, session)).status, 401);
    assert.equal((await save(profile.id, session)).status, 401);
  }
  assert.deepEqual(reads, []);
  assert.deepEqual(writes, []);
  const found = await get(profile.id, profile);
  assert.equal(found.status, 200);
  assert.match(found.headers.get("cache-control"), /no-store/);
  assert.equal((await save(profile.id, profile)).status, 200);
  assert.deepEqual(reads, [profile.id]);
  assert.deepEqual(writes, [[profile.id, storeData, profile.email, 4]]);
});

test("legacy profiles retain their email and old clients can omit the expected revision", async () => {
  assert.equal((await get("legacy-profile")).status, 200);
  assert.equal((await save("legacy-profile", null, { expectedRevision: undefined })).status, 200);
  assert.deepEqual(writes, [["legacy-profile", storeData, "client@example.test", undefined]]);
});

test("a stale revision is a conflict, never a successful response", async () => {
  globalThis.testWorkspaces.write = () => null;
  const response = await save(profile.id, profile);
  assert.equal(response.status, 409);
  assert.notEqual((await response.json()).success, true);
});

test("malformed identities and revisions cannot reach the repository", async () => {
  for (const id of ["", "  ", 42, null, {}, ["wrong"]]) {
    assert.equal((await save(id, profile)).status, 400);
  }
  for (const expectedRevision of [-1, null, "4", 3.5]) {
    assert.equal((await save(profile.id, profile, { expectedRevision })).status, 400);
  }
  assert.equal((await get(" ")).status, 400);
  assert.deepEqual(reads, []);
  assert.deepEqual(writes, []);
});
