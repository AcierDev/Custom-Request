import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getArtSnapshot, subscribeArtSnapshot, type ArtSnapshot } from "./artSnapshot";
import { prepareArtworkModel, type ArtworkFormat } from "./exportUsdz";

const MAX_AGE = 55 * 60_000; // Leave time for a native viewer to retrieve the hour-long file.
const noSnapshot = () => null;

interface PreparedFile {
  snapshot: ArtSnapshot;
  format: ArtworkFormat;
  expires: number;
  url: string;
}

export function isCurrentFile(file: PreparedFile) {
  return file.snapshot === getArtSnapshot() && file.expires > Date.now();
}

/** Warm up a single file. Discard slow completions after the design changes. */
export function useArtworkModel(format: ArtworkFormat | null) {
  const snapshot = useSyncExternalStore(subscribeArtSnapshot, getArtSnapshot, noSnapshot);
  const [file, setFile] = useState<PreparedFile | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const start = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!format || !snapshot?.instances.length) return;
    const request = new AbortController();
    let active = true;
    let started = false;
    let timer: ReturnType<typeof setTimeout>;
    const begin = () => {
      if (started) return;
      started = true;
      clearTimeout(timer);
      timer = setTimeout(() => request.abort(), 45_000);
      setFailed(false);
      prepareArtworkModel(snapshot, format, request.signal).then((url) => {
        if (!active || snapshot !== getArtSnapshot()) return;
        request.signal.throwIfAborted();
        clearTimeout(timer);
        start.current = null;
        setFile({ snapshot, format, url, expires: Date.now() + MAX_AGE });
        timer = setTimeout(() => setFile(null), MAX_AGE);
      }).catch(() => {
        if (active && snapshot === getArtSnapshot()) {
          clearTimeout(timer);
          setFailed(true);
        }
      });
    };
    start.current = begin;
    timer = setTimeout(begin, format === "usdz" ? 650 : 0);
    return () => {
      active = false;
      start.current = null;
      clearTimeout(timer);
      request.abort();
    };
  }, [snapshot, format, attempt]);

  const current = file && file.snapshot === snapshot && file.format === format ? file : null;
  const prepare = () => {
    if (current && isCurrentFile(current)) return;
    if (failed || !start.current) {
      setFailed(false);
      setFile(null);
      setAttempt((n) => n + 1);
    } else {
      start.current();
    }
  };
  return { snapshot, file: current, failed, prepare };
}
