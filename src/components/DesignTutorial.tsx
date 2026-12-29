import { CircleHelp } from "lucide-react";

// Help is available on demand. No timers or absolute positioning around
// controls which may be in a different tab or off screen on a phone.
export function DesignTutorial({ mobile }: { mobile: boolean }) {
  return (
    <details className="mt-3 border-t border-white/10 pt-1">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm font-medium text-slate-100 hover:bg-white/5">
        <CircleHelp className="size-4" /> Viewer tips
      </summary>
      <div className="space-y-2 px-2 pb-3 text-sm leading-relaxed text-slate-300">
        <p>{mobile ? "Drag to rotate. Pinch to zoom." : "Drag to rotate, scroll to zoom and drag with the right mouse button to move the pivot."} Use Fit to return to the front.</p>
        <p>Choose a design and grid under Artwork. Room changes the lighting and wall. Layout lets you space the panels.</p>
        <p>Save image creates a picture. Share Design makes an interactive preview link.</p>
        {!mobile && <p>Press <kbd className="rounded border border-white/15 px-1.5 py-0.5">H</kbd> to hide or show the controls.</p>}
      </div>
    </details>
  );
}
