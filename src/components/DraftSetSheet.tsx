"use client";

import { useState } from "react";
import { useCustomStore } from "@/store/customStore";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Share2, Trash2 } from "lucide-react";
import { ShareLinkControls, useShareLink } from "./ShareLinkControls";
import { motion, AnimatePresence } from "framer-motion";

interface DraftSetSheetProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DraftSetSheet({ isOpen, onOpenChange }: DraftSetSheetProps) {
  const draftSet = useCustomStore((state) => state.draftSet);
  const createSet = useCustomStore((state) => state.createSharedDesignSet);
  const removeFromDraftSet = useCustomStore((state) => state.removeFromDraftSet);
  const clearDraftSet = useCustomStore((state) => state.clearDraftSet);
  const updateLabel = useCustomStore((state) => state.updateDraftSetItemLabel);
  const [sharedDraft, setSharedDraft] = useState<typeof draftSet | null>(null);

  // Draft edits, including renames, replace the array. Invalidate the link
  // immediately without silently publishing the edits.
  const sharing = sharedDraft === draftSet && draftSet.length > 0;
  const link = useShareLink({
    source: isOpen && sharing ? draftSet : null,
    createLink: async () => {
      const result = await createSet(
        draftSet.map(({ label, designData }) => ({ label, designData })),
      );
      if (!result.success) throw new Error(result.error);
      return result.setUrl;
    },
  });

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-dvh w-full flex-col overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-md sm:px-6">
        <SheetHeader>
          <SheetTitle>Design set</SheetTitle>
          <SheetDescription>
            Name your designs and share them with one link.
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-36 flex-1 flex-col overflow-hidden">
          {draftSet.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-4 text-muted-foreground">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
                <Share2 className="w-8 h-8 opacity-50" />
              </div>
              <p className="mb-2 font-medium">Your set is empty</p>
              <p className="text-sm">
                Use “Add to Set” in the viewer to include your current design.
              </p>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <div className="space-y-4 pb-4">
                <AnimatePresence initial={false}>
                  {draftSet.map((item, index) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="rounded-lg border bg-card p-3"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <Input
                          aria-label={`Name for design ${index + 1}`}
                          value={item.label}
                          onChange={(e) =>
                            updateLabel(item.id, e.target.value)
                          }
                          className="h-11 min-w-0 flex-1 bg-white/5 px-2 font-medium"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          type="button"
                          aria-label={`Remove ${item.label || "design " + (index + 1)} from set`}
                          className="h-11 w-11 shrink-0 text-slate-300 hover:text-red-300"
                          onClick={() => removeFromDraftSet(item.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 gap-x-3 gap-y-1 text-xs text-muted-foreground min-[390px]:grid-cols-2">
                        <div>
                          <span className="font-medium">Size:</span>{" "}
                          {item.designData.dimensions.width}" x{" "}
                          {item.designData.dimensions.height}"
                        </div>
                        <div>
                          <span className="font-medium">Style:</span>{" "}
                          <span className="capitalize">
                            {item.designData.style}
                          </span>
                        </div>
                        <div>
                          <span className="font-medium">Orientation:</span>{" "}
                          <span className="capitalize">
                            {item.designData.orientation}
                          </span>
                        </div>
                        <div>
                          <span className="font-medium">Colors:</span>{" "}
                          {item.designData.customPalette.length}
                        </div>
                      </div>

                      <div className="mt-3 flex gap-1 h-3 rounded-full overflow-hidden bg-muted">
                        {item.designData.customPalette
                          .slice(0, 10)
                          .map((c, i) => (
                            <div
                              key={i}
                              className="flex-1 h-full"
                              style={{ backgroundColor: c.hex }}
                              title={c.name || c.hex}
                            />
                          ))}
                        {item.designData.customPalette.length === 0 && (
                          <div className="w-full h-full bg-muted-foreground/20" />
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          )}
        </div>

        <SheetFooter className="mt-auto shrink-0 border-t pt-4 sm:flex-col">
          {sharing ? (
            <ShareLinkControls {...link} />
          ) : draftSet.length > 0 ? (
            <div className="flex w-full gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 px-3 text-red-300 hover:text-red-200"
                onClick={clearDraftSet}
              >
                Clear all
              </Button>
              <Button
                type="button"
                className="h-11 flex-1 px-3"
                onClick={() => setSharedDraft(draftSet)}
              >
                <Share2 /> Share set ({draftSet.length})
              </Button>
            </div>
          ) : null}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
