"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "@/lib/toast";

export function PaintCodeButton({ code, lowes = false, custom = false }: { code: string; lowes?: boolean; custom?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      toast.error(custom ? "Copy the paint brand, code and name manually." : "Select the paint code to copy it manually.");
    }
  }
  return (
    <button type="button" onClick={copyCode} title={custom ? code : undefined}
      aria-label={copied ? `Copied ${code}` : custom ? "Copy PRO+ custom color request for " + code
        : `Copy ${lowes ? "Lowe’s lookup" : "paint"} code ${code}`}
      className="inline-flex min-h-7 max-w-full items-center gap-1 rounded text-left text-xs font-medium text-sky-200 hover:text-white focus-visible:ring-2">
      <span className="select-all break-words">{custom ? copied ? "Copied" : "Copy PRO+ request" : code}</span>
      {copied ? <Check className="size-3 shrink-0 text-teal-200" /> : <Copy className="size-3 shrink-0" />}
    </button>
  );
}
