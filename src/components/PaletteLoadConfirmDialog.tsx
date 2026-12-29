import { useState, useEffect } from "react";
import { useCustomStore } from "@/store/customStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertTriangle, Save, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";

interface PaletteLoadConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  paletteToLoad: {
    name: string;
    type: "saved" | "official" | "import" | "version";
  };
}

export function PaletteLoadConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  paletteToLoad,
}: PaletteLoadConfirmDialogProps) {
  const { customPalette, savePalette, editingPaletteId } = useCustomStore();
  const [saveName, setSaveName] = useState("");

  const handleSaveAndContinue = () => {
    if (!saveName.trim()) return;
    try {
      // Use the normal versioning path so the saved colors, paint inputs
      // and active version stay consistent. The store update is synchronous.
      savePalette(saveName.trim());
    } catch (error) {
      toast.error("Failed to save palette");
      console.error("Error saving palette:", error);
      return;
    }
    toast.success('Saved "' + saveName.trim() + '"');
    onConfirm();
  };

  const handleCancel = () => {
    onClose();
    setSaveName("");
  };

  // Reset the default on each opening, without refilling a name the user clears.
  useEffect(() => {
    if (isOpen) {
      if (editingPaletteId) {
        const existingPalette = useCustomStore
          .getState()
          .savedPalettes.find((p) => p.id === editingPaletteId);
        setSaveName(existingPalette?.name || "");
      } else {
        setSaveName(`My Palette ${new Date().toLocaleDateString()}`);
      }
    }
  }, [isOpen, editingPaletteId]);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Replace Current Palette?
          </DialogTitle>
          <DialogDescription>
            Your {customPalette.length}-color draft has unsaved changes. Save it before loading “{paletteToLoad.name}”?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Current palette preview */}
          <div className="bg-gray-800/50 p-3 rounded-md">
            <p className="text-sm font-medium text-slate-300 mb-2">
              Current palette
            </p>
            <div className="flex h-6 w-full rounded-sm overflow-hidden border border-white/10">
              {customPalette.map((color, index) => (
                <div
                  key={`${color.hex}-${index}`}
                  className="flex-1 h-full"
                  style={{ backgroundColor: color.hex }}
                  title={color.name || color.hex}
                />
              ))}
            </div>
          </div>

          {/* Save option */}
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="palette-name">
                {editingPaletteId ? "Update palette name" : "Save as"}
              </Label>
              <Input
                id="palette-name"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="Enter palette name"
                className="w-full"
              />
            </div>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <div className="flex gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              onClick={handleCancel}
              className="flex-1 sm:flex-none"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirm}
              className="flex-1 sm:flex-none"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Discard
            </Button>
          </div>
          <Button
            onClick={handleSaveAndContinue}
            disabled={!saveName.trim()}
            className="w-full sm:w-auto bg-blue-600 hover:bg-blue-500 ring-1 ring-blue-400/40 text-white"
          >
            <Save className="h-4 w-4 mr-2" />
            {editingPaletteId ? "Save Version & Continue" : "Save & Continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
