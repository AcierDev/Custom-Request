import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, extname, resolve as resolvePath } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { transformSync } = require("next/dist/build/swc");
const TEST_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolvePath(TEST_DIRECTORY, "..", "..");
const PROJECT_FILE_EXTENSIONS = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  "/index.ts",
  "/index.tsx",
  "/index.js",
];
const TYPESCRIPT_EXTENSIONS = new Set([".ts", ".tsx"]);

const resolveProjectFile = (basePath) =>
  PROJECT_FILE_EXTENSIONS.map((suffix) => `${basePath}${suffix}`).find(
    (candidate) => existsSync(candidate),
  );

registerHooks({
  resolve(specifier, context, nextResolve) {
    let basePath;
    if (specifier.startsWith("@/")) {
      basePath = resolvePath(PROJECT_ROOT, "src", specifier.slice(2));
    } else if (
      specifier.startsWith(".") &&
      context.parentURL?.startsWith("file:")
    ) {
      basePath = resolvePath(
        dirname(fileURLToPath(context.parentURL)),
        specifier,
      );
    }

    const projectFile = basePath ? resolveProjectFile(basePath) : undefined;
    return projectFile
      ? { url: pathToFileURL(projectFile).href, shortCircuit: true }
      : nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    const filename = url.startsWith("file:") ? fileURLToPath(url) : "";
    if (!TYPESCRIPT_EXTENSIONS.has(extname(filename))) {
      return nextLoad(url, context);
    }

    const result = transformSync(readFileSync(filename, "utf8"), {
      filename,
      jsc: {
        parser: { syntax: "typescript", tsx: filename.endsWith(".tsx") },
        transform: { react: { runtime: "automatic" } },
        target: "es2022",
      },
      module: { type: "es6" },
      sourceMaps: false,
    });
    return { format: "module", source: result.code, shortCircuit: true };
  },
});

const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { ShareDesignButton } = await import("./ShareDesignButton.tsx");

test("desktop Share Design action fully rounds the dock end-cap", () => {
  const markup = renderToStaticMarkup(
    React.createElement(ShareDesignButton, {
      isMobile: false,
      onClick() {},
    }),
  );

  assert.match(markup, /class="[^"]*rounded-full[^"]*"/);
  assert.doesNotMatch(markup, /\brounded-md\b/);
  assert.match(markup, />Share Design</);
});

const { ShareLinkControls } = await import("./ShareLinkControls.tsx");

test("pending and failed links expose no copy or open actions", () => {
  const render = (url) => renderToStaticMarkup(
    React.createElement(ShareLinkControls, { url, retry() {} }),
  );
  const pending = render(undefined);
  const failed = render(null);
  assert.match(pending, /Creating link/);
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Try again/);
  assert.doesNotMatch(pending + failed, /Copy link|href=|readonly/i);
});

test("a ready share has a selectable fallback, named actions and a real link", () => {
  const url = "https://custom.everwood.shop/shared/one";
  const markup = renderToStaticMarkup(
    React.createElement(ShareLinkControls, { url, retry() {} }),
  );
  assert.match(markup, /aria-label="Share link"/);
  assert.match(markup, /readOnly/i);
  assert.ok(markup.includes(`value="${url}"`));
  assert.ok(markup.includes(`href="${url}"`));
  assert.match(markup, /Copy link/);
  assert.match(markup, /Open/);
  assert.match(markup, /rel="noopener noreferrer"/);
});
