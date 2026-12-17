import { appPath } from "../appPaths";

/**
 * Use on a native rel=ar link containing exactly one image. `#allowsContentScaling=0` locks real-world (life-size) scale;
 * `canonicalWebPageURL` gives Quick Look a sane page to share back to.
 */
export function getQuickLookHref(usdzUrl: string, canonicalWebPageURL?: string): string {
  const fragments = ["allowsContentScaling=0"];
  if (canonicalWebPageURL) {
    fragments.push(
      "canonicalWebPageURL=" + encodeURIComponent(canonicalWebPageURL)
    );
  }
  return `${appPath(usdzUrl)}#${fragments.join("&")}`;
}
