"use client";

import { useCallback, useEffect, useState } from "react";
import { appPath } from "@/lib/appPaths";
import type { PaintColor } from "@/lib/paint";

const CATALOGS = ["behr", "sherwin", "valspar", "ppg", "benjamin_moore", "hgtv_home"];
const EMPTY: PaintColor[] = [];
let pending: Promise<PaintColor[]> | undefined;

// Share a snapshot across the palette editor and both viewers. Never match
// against an incomplete set, or cache a failed download across retries.
function loadCatalog() {
  return pending ??= Promise.all(CATALOGS.map(async (brand) => {
    const path = appPath(`/paints/${brand}/colors.json?v=lowes-20261214`);
    const result = await fetch(path);
    if (!result.ok) throw new Error(`Paint catalog ${brand}: ${result.status}`);
    const colors: PaintColor[] = await result.json();
    if (!Array.isArray(colors) || !colors.length ||
        colors.some((p) => !p?.name || !p.brand || !/^#[0-9a-f]{6}$/i.test(p.hex))) {
      throw new Error(`Invalid paint catalog: ${brand}`);
    }
    return colors;
  })).then((sets) => sets.flat()).catch((error) => {
    pending = undefined;
    throw error;
  });
}

export function usePaintCatalog(enabled = true) {
  const [colors, setColors] = useState<PaintColor[]>(EMPTY);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  useEffect(() => {
    if (!enabled || colors.length) return;
    let active = true;
    setError(false);
    loadCatalog().then(
      (result) => { if (active) setColors(result); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [enabled, colors, attempt]);
  return { colors, loaded: colors.length > 0, error, retry };
}
