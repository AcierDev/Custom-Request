"use client";

import { Box, ImagePlus, Palette, Share2, CircleHelp } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

const steps = [
  { icon: Palette, title: "Choose a palette", text: "Try an official design, mix your own colors or pick them from a photo. Use Paint list to compare the closest paint matches." },
  { icon: Box, title: "Shape the artwork", text: "In Viewer, choose the grid size and square size. Change how colors flow under Artwork. Drag to rotate, then pinch or scroll to zoom." },
  { icon: ImagePlus, title: "See it on a wall", text: "Open Your room and use a sample or your own photo. Mark a rectangle of known height on the wall to set the scale." },
  { icon: Share2, title: "Keep or share a design", text: "Save a palette to edit later. In Viewer, save an image or use Share Design for a link anyone can open." },
];

export function Onboarding() {
  return (
    <Dialog>
      <DialogTrigger className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white">
        <CircleHelp className="size-4" /> How it works
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto rounded-2xl border-white/10 bg-[#111926] text-white">
        <DialogHeader>
          <DialogTitle className="text-xl">How it works</DialogTitle>
          <DialogDescription className="sr-only">A quick guide to the Everwood design studio</DialogDescription>
        </DialogHeader>
        <ol className="divide-y divide-white/10">
          {steps.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-4 py-4 first:pt-1 last:pb-0">
              <Icon aria-hidden className="mt-1 size-5 shrink-0 text-sky-200" />
              <div>
                <h3 className="font-medium">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
