import assert from "node:assert/strict";
import test from "node:test";
import { createFloorPreparation } from "./floorPreparation.ts";

function harness() {
  const events = [];
  const requests = [];
  const stage = createFloorPreparation((state) => events.push(state), () => events.push("error"));
  function load(url, signal) {
    const request = Promise.withResolvers();
    requests.push({ url, signal, ...request });
    return request.promise;
  }
  const model = { disposed: false, dispose() { this.disposed = true; } };
  return { stage, load, events, requests, model };
}

test("a warm model transfers synchronously on the original camera tap", async () => {
  const { stage, load, events, requests, model } = harness();
  stage.warm("one", load);
  requests[0].resolve(model);
  await requests[0].promise;
  assert.deepEqual(events, []);
  assert.equal(stage.takeOrLoad("one", load), model);
  assert.equal(requests.length, 1);
  stage.cancel();
  assert.equal(model.disposed, false);
  assert.equal(stage.takeOrLoad("one", load), undefined);
  assert.equal(requests.length, 2);
});

test("an early tap joins the same download and asks for a fresh camera gesture", async () => {
  const { stage, load, events, requests, model } = harness();
  stage.warm("three", load);
  assert.equal(stage.takeOrLoad("three", load), undefined);
  requests[0].resolve(model);
  await requests[0].promise;
  assert.deepEqual(events, [{ url: "three", ready: false }, { url: "three", ready: true }]);
  assert.equal(stage.takeOrLoad("three", load), model);
  assert.equal(requests.length, 1);
});

test("changing finishes or cancelling discards stale models, even after late decoding", async () => {
  const { stage, load, events, requests, model } = harness();
  stage.takeOrLoad("walnut", load);
  stage.warm("maple", load);
  assert.equal(requests[0].signal.aborted, true);
  requests[0].resolve(model);
  await requests[0].promise;
  assert.equal(model.disposed, true);
  const next = { ...model, disposed: false };
  requests[1].resolve(next);
  await requests[1].promise;
  stage.cancel();
  assert.equal(next.disposed, true);
  assert.deepEqual(events, [{ url: "walnut", ready: false }, null]);
});

test("a failed background decode is silent and an explicit retry can report a failure", async () => {
  const { stage, load, events, requests } = harness();
  stage.warm("one", load);
  requests[0].reject(new Error("offline"));
  await assert.rejects(requests[0].promise);
  assert.deepEqual(events, []);
  stage.takeOrLoad("one", load);
  requests[1].reject(new Error("offline"));
  await assert.rejects(requests[1].promise);
  assert.deepEqual(events, [{ url: "one", ready: false }, null, "error"]);
});
