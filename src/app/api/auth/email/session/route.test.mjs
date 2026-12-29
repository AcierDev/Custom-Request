import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const mocks = new Map([
  ["next/server", "export const NextRequest = Request, NextResponse = Response"],
  ["@/lib/appPaths", "export const appUrl = (path, origin) => new URL(path, origin).href"],
  ["@/lib/emailIdentity", `
    export const getEmailSession = request => request.profile;
    export const endEmailSession = request => { request.revoked = true; };
  `],
]);
registerHooks({
  resolve(specifier, context, next) {
    if (!mocks.has(specifier)) return next(specifier, context);
    return { url: "data:text/javascript," + encodeURIComponent(mocks.get(specifier)), shortCircuit: true };
  },
});
const { DELETE } = await import("./route.ts");

test("only the intended current email session is revoked, legacy sign-out remains supported", async () => {
  for (const [expected, current, status] of [
    ["email-first", "email-first", 200],
    ["email-first", "email-second", 409],
    ["email-first", null, 401],
    [undefined, "email-first", 200],
  ]) {
    const headers = new Headers({ "sec-fetch-site": "same-origin" });
    if (expected !== undefined) headers.set("X-Everwood-User-Id", expected);
    const request = { headers, profile: current && { id: current }, revoked: false };
    const response = await DELETE(request);
    assert.equal(response.status, status);
    assert.equal(request.revoked, status === 200);
  }
});
