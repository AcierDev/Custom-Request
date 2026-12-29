"use client";

import { useMemo } from "react";
import { useCustomStore } from "@/store/customStore";
import { useAuth } from "@/lib/auth-context";
import { appUrl } from "@/lib/appPaths";
import { ShareLinkDialog } from "./ShareLinkControls";

interface ShareDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ShareDialog({ isOpen, onClose }: ShareDialogProps) {
  const createSharedDesign = useCustomStore((state) => state.createSharedDesign);
  const getSnapshot = useCustomStore((state) => state.getShareableStateSnapshot);
  const { user } = useAuth();

  // Read the full snapshot only when opening, never on each edit in the viewer.
  const source = useMemo(
    () => isOpen ? JSON.stringify([user?.id, getSnapshot()]) : null,
    [isOpen, getSnapshot, user?.id],
  );

  return (
    <ShareLinkDialog
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      title="Share design"
      description="Anyone with the link can view this version without signing in."
      source={source}
      createLink={async () => {
        const result = await createSharedDesign(user?.id, user?.email);
        if (!result.success || !result.shareId) {
          throw new Error(result.error || "Failed to share design");
        }
        return result.shareUrl || appUrl(`/shared/${result.shareId}`);
      }}
    />
  );
}
