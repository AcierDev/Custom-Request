import assert from "node:assert/strict";
import test from "node:test";
import { createLinkRequest, copyShareLink } from "./shareLink.ts";

const firstUrl = "https://custom.everwood.shop/shared/one";
const secondUrl = "https://custom.everwood.shop/shared/two";

test("one request per snapshot, including rapid reopen and effect replay", async () => {
  const request = createLinkRequest();
  let calls = 0;
  const generate = async () => (++calls === 1 ? firstUrl : secondUrl);
  const initial = request("one", 0, generate);
  assert.equal(request("one", 0, generate), initial);
  assert.equal(await initial, firstUrl);
  assert.equal(await request("one", 0, generate), firstUrl);
  assert.equal(calls, 1);
  assert.equal(await request("one", 1, generate), secondUrl);
  assert.equal(calls, 2);
});

test("a late failed request cannot erase the edited set's link", async () => {
  const request = createLinkRequest();
  const old = Promise.withResolvers();
  const draft = [{ id: "a", label: "First" }];
  const renamed = [{ id: "a", label: "Edited" }];
  const initial = request(draft, 0, () => old.promise);
  const edited = request(renamed, 0, async () => secondUrl);
  assert.equal(await edited, secondUrl);
  old.reject(new Error("Offline"));
  await assert.rejects(initial, /Offline/);
  assert.equal(request(renamed, 0, async () => firstUrl), edited);
});

test("failed or invalid responses can be retried without exposing the last design", async () => {
  const request = createLinkRequest();
  await request("one", 0, async () => firstUrl);
  await assert.rejects(request("two", 0, async () => ""));
  await assert.rejects(request("two", 0, async () => "data:text/plain,invalid"));
  assert.equal(await request("two", 0, async () => secondUrl), secondUrl);
});

test("copy waits for the system clipboard and reports denial or absence", async () => {
  assert.equal(await copyShareLink(firstUrl, null), false);
  const denied = { writeText: async () => { throw new Error("Permission denied"); } };
  assert.equal(await copyShareLink(firstUrl, denied), false);
  const pending = Promise.withResolvers();
  let text;
  const clipboard = { writeText: (url) => { text = url; return pending.promise; } };
  assert.equal(await copyShareLink("", clipboard), false);
  assert.equal(text, undefined);
  const copying = copyShareLink(firstUrl, clipboard);
  assert.equal(text, firstUrl);
  pending.reject(new Error("Clipboard unavailable"));
  assert.equal(await copying, false);
  assert.equal(await copyShareLink(firstUrl, { writeText: async () => {} }), true);
});
