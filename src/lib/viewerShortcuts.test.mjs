import assert from "node:assert/strict";
import test from "node:test";
import { shouldToggleViewerControls } from "./viewerShortcuts.ts";

test("H toggles once in the scene, never during composition or browser commands", () => {
  assert.equal(shouldToggleViewerControls({ key: "h" }), true);
  assert.equal(shouldToggleViewerControls({ key: "H", shiftKey: true }), true);
  assert.equal(shouldToggleViewerControls({ key: "w" }), false);
  for (const key of ["isComposing", "defaultPrevented", "repeat", "ctrlKey", "metaKey", "altKey"]) {
    assert.equal(shouldToggleViewerControls({ key: "h", [key]: true }), false);
  }
});

test("typing White in paint search or editing a size cannot hide the interface", () => {
  for (const selector of ["input", "textarea", "select", '[role="dialog"]', '[role="textbox"]']) {
    const target = { closest: (query) => query.split(", ").includes(selector) ? {} : null };
    assert.equal(shouldToggleViewerControls({ key: "h", target }), false);
  }
  assert.equal(shouldToggleViewerControls({ key: "h", target: { isContentEditable: true } }), false);
});
