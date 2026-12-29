import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Exercise the actual service with a collection that only implements
// revision matching, projection and MongoDB's built-in unique _id index.
const service = new URL("./userDataService.ts", import.meta.url);
const documents = new Map();
globalThis.workspaceTestCollection = {
  async findOneAndUpdate(filter, update) {
    for (const doc of documents.values()) {
      if (doc.userId !== filter.userId) continue;
      const match = filter["storeData.dataSyncVersion"];
      const allowed = match?.$in ?? [match];
      if (!allowed.includes(doc.storeData.dataSyncVersion ?? null)) continue;
      Object.assign(doc, update.$set);
      return { _id: doc._id };
    }
    return null;
  },
  async findOne({ userId }) {
    return [...documents.values()].find((doc) => doc.userId === userId);
  },
  async insertOne(doc) {
    const key = String(doc._id);
    if (documents.has(key)) throw Object.assign(new Error("Duplicate key"), { code: 11000 });
    documents.set(key, doc);
    return { insertedId: doc._id };
  },
};
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === service.href && specifier === "./mongodb") {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export const getCollection = async () => globalThis.workspaceTestCollection",
      };
    }
    return next(specifier, context);
  },
});
const { saveUserData } = await import(service.href);
test.beforeEach(() => documents.clear());
test.after(() => { delete globalThis.workspaceTestCollection; });

test("two concurrent first saves create only one workspace", async () => {
  const results = await Promise.all(["first", "second"].map((name) =>
    saveUserData("guest-upgrade", { dataSyncVersion: 1, name }, undefined, 0)));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(documents.size, 1);
  const doc = [...documents.values()][0];
  assert.equal(results.find(Boolean), doc._id.toString());
  assert.equal(doc.storeData.name, "first");
});

test("an older tab's initial v2 cannot overwrite v1, but an explicit v1 edit can", async () => {
  const initial = { dataSyncVersion: 1, name: "Fresh draft" };
  const id = await saveUserData("owner", initial, undefined, 0);
  assert.ok(id);
  assert.equal(await saveUserData("owner", { dataSyncVersion: 2, name: "Idle tab" }), null);
  assert.equal(documents.size, 1);
  assert.deepEqual(documents.get(id).storeData, initial);
  const updated = { dataSyncVersion: 2, name: "Intentional edit" };
  assert.equal(await saveUserData("owner", updated, undefined, 1), id);
  assert.deepEqual(documents.get(id).storeData, updated);
});

test("only one tab advances an existing revision, including a nonempty library", async () => {
  const key = "older-id";
  const doc = { userId: "owner", _id: key, storeData: { dataSyncVersion: 12 } };
  documents.set(key, doc);
  const save = (name) => saveUserData("owner", {
    dataSyncVersion: 13, savedPalettes: [{ name }],
  }, undefined, 12);
  assert.deepEqual(await Promise.all([save("updated"), save("stale")]), [key, null]);
  assert.equal(doc.storeData.savedPalettes[0].name, "updated");
  assert.equal(await saveUserData("owner", { dataSyncVersion: 25 }, undefined, 13), null);
  assert.equal(await saveUserData("owner", { dataSyncVersion: 1 }, undefined, 0), null);
  assert.equal(documents.size, 1);
});

test("unversioned data and older browser requests migrate without a second document", async () => {
  documents.set("a", { userId: "a", _id: "a", storeData: {} });
  documents.set("b", { userId: "b", _id: "b", storeData: {} });
  assert.equal(await saveUserData("a", { dataSyncVersion: 1 }, undefined, 0), "a");
  assert.equal(await saveUserData("b", { dataSyncVersion: 2 }), "b");
  assert.equal(await saveUserData("b", { dataSyncVersion: 3 }), "b");
  assert.equal(await saveUserData("b", { dataSyncVersion: 3 }), null);
  assert.equal(await saveUserData("a", { dataSyncVersion: 99 }), null);
  assert.equal(await saveUserData("c", { dataSyncVersion: 3 }), null);
  assert.equal(await saveUserData("d", {}), null);
  assert.equal(documents.size, 2);
});
