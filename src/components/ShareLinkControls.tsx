"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Link2, Loader2, RefreshCw, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { copyShareLink, createLinkRequest, type ShareSource } from "./shareLink";

interface ShareOptions {
  source: ShareSource | null;
  createLink: () => Promise<string>;
  onShared?: (url: string) => void;
}

export function useShareLink({ source, createLink, onShared }: ShareOptions) {
  const [request] = useState(createLinkRequest);
  const [revision, setRevision] = useState(0);
  const attempt = useMemo(() => ({ source, revision }), [source, revision]);
  const [result, setResult] = useState<{
    attempt: typeof attempt;
    url: string | null;
  } | null>(null);
  const create = useEffectEvent(createLink);
  const notify = useEffectEvent((url: string) => onShared?.(url));

  useEffect(() => {
    if (attempt.source === null) return;
    let active = true;
    request(attempt.source, attempt.revision, () => create()).then(
      (url) => {
        if (!active) return;
        setResult({ attempt, url });
        notify(url);
      },
      () => {
        if (active) setResult({ attempt, url: null });
      },
    );
    return () => {
      active = false;
    };
  }, [request, attempt]);

  // Never offer a previous link while the next design is being shared.
  return {
    url: result?.attempt === attempt ? result.url : undefined,
    retry: () => setRevision(revision + 1),
  };
}

function ReadyLink({ url }: { url: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"idle" | "copying" | "copied" | "manual" | "share-error">("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  const copy = async () => {
    setStatus("copying");
    if (await copyShareLink(url)) {
      setStatus("copied");
    } else {
      input.current?.focus();
      input.current?.select();
      setStatus("manual");
    }
  };

  const share = async () => {
    setStatus("idle");
    try {
      await navigator.share({ title: "Everwood", url });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setStatus("share-error");
    }
  };

  return (
    <div className="space-y-3">
      <Input
        ref={input}
        aria-label="Share link"
        readOnly
        value={url}
        className="h-11 min-w-0 select-text bg-white/5"
        onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => event.currentTarget.select()}
      />
      <div className="flex flex-wrap gap-2 max-[359px]:[&_svg]:hidden">
        <Button type="button" className="h-11 flex-1 gap-1.5 px-2" onClick={copy} disabled={status === "copying"}>
          {status === "copied" ? <Check /> : <Copy />}
          {status === "copied" ? "Copied" : "Copy link"}
        </Button>
        {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
          <Button type="button" variant="outline" className="h-11 flex-1 gap-1.5 px-2" onClick={share}>
            <Share /> Share
          </Button>
        )}
        <Button asChild variant="outline" className="h-11 flex-1 gap-1.5 px-2">
          <a href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink /> Open
          </a>
        </Button>
      </div>
      <p role="status" className="text-sm text-slate-300 empty:hidden">
        {status === "copied" && <span className="sr-only">Link copied</span>}
        {status === "manual" && "Automatic copy is unavailable. Select the link above and choose Copy."}
        {status === "share-error" && "Sharing is unavailable. Copy the link and send it instead."}
      </p>
    </div>
  );
}

export function ShareLinkControls({ url, retry }: ReturnType<typeof useShareLink>) {
  if (url === undefined) {
    return (
      <div role="status" className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin" />
        Creating link…
      </div>
    );
  }

  if (url === null) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-amber-200">Couldn’t create a link. Check your connection and try again.</p>
        <Button type="button" className="h-11 w-full" onClick={retry}>
          <RefreshCw /> Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <ReadyLink key={url} url={url} />
      <Button type="button" variant="ghost" className="mt-1 h-11 w-full text-slate-300" onClick={retry}>
        <RefreshCw /> Create another link
      </Button>
    </div>
  );
}

export function ShareLinkDialog({
  open,
  onOpenChange,
  title,
  description,
  ...options
}: ShareOptions & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
}) {
  const link = useShareLink(options);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-1 sm:max-w-md">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Link2 className="h-5 w-5 text-sky-300" /> {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {options.source !== null && <ShareLinkControls {...link} />}
      </DialogContent>
    </Dialog>
  );
}
