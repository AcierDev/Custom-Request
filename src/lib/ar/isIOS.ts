// iPadOS can present as a desktop Mac. Browser names alone (especially
// DuckDuckGo) are ambiguous and must never send Android a USDZ file.
export function usesQuickLook(ua: string, maxTouchPoints: number): boolean {
  if (/Android/i.test(ua)) return false;
  return /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && maxTouchPoints > 1);
}

export function isIOSARCapable(): boolean {
  return typeof navigator !== "undefined" &&
    usesQuickLook(navigator.userAgent, navigator.maxTouchPoints);
}
