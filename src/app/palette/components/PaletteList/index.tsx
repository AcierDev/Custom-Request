"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useCustomStore, SavedPalette } from "@/store/customStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Search,
  Palette,
  Layers,
  X,
  Check,
} from "lucide-react";
import { PaletteCard } from "./PaletteCard";
import { FolderSection } from "./FolderSection";
import { useRouter } from "next/navigation";
import { usePaletteLoadConfirm } from "@/hooks/usePaletteLoadConfirm";
import { PaletteLoadConfirmDialog } from "@/components/PaletteLoadConfirmDialog";
import { ShareSetDialog } from "@/components/ShareSetDialog";
import { VersionHistoryDialog } from "./VersionHistoryDialog";

export function PaletteList() {
  const {
    savedPalettes,
    deletePalette,
    loadPaletteForEditing,
    editingPaletteId,
  } = useCustomStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isShareSetOpen, setIsShareSetOpen] = useState(false);
  const router = useRouter();

  // For navigation to the Create tab
  const setActiveTab = useCustomStore((state) => state.setActiveTab);

  // Use the confirmation dialog hook
  const {
    isConfirmDialogOpen,
    paletteToLoad,
    requestPaletteLoad,
    handleConfirm,
    handleCancel,
  } = usePaletteLoadConfirm();

  const query = searchQuery.trim().toLowerCase();
  const filtering = Boolean(query) || filter !== "all";
  const filteredPalettes = filtering ? savedPalettes
    .filter((palette) => {
      if (filter === "public" && !palette.isPublic) return false;
      if (filter === "private" && palette.isPublic) return false;
      if (filter === "versions" && (palette.versions?.length ?? 1) < 2) return false;
      return !query || palette.name.toLowerCase().includes(query) ||
        palette.colors.some((color) =>
          [color.name, color.hex, color.paintSourceName, color.paintSourceHex]
            .some((value) => value?.toLowerCase().includes(query)),
        );
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) : [];

  const openPalette = (palette: SavedPalette, preview: boolean) => {
    const navigate = () => {
      if (preview) router.push("/viewer");
      else setActiveTab("create");
    };
    requestPaletteLoad({ name: palette.name, type: "saved", id: palette.id }, () => {
      loadPaletteForEditing(palette.id);
      navigate();
    }, navigate);
  };

  const handleEdit = (id: string) => {
    const palette = savedPalettes.find((p) => p.id === id);
    if (palette) openPalette(palette, false);
  };

  const handleDelete = (id: string) => {
    setConfirmDelete(id);
  };

  const confirmDeletePalette = () => {
    if (confirmDelete) {
      deletePalette(confirmDelete);
      setConfirmDelete(null);
    }
  };

  const handleVisualize = (palette: SavedPalette) => openPalette(palette, true);

  const isSelected = (id: string) => selectedIds.includes(id);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds([]);
  };

  const selectedPalettes = useMemo(() => {
    return selectedIds
      .map((id) => savedPalettes.find((p) => p.id === id))
      .filter((p): p is SavedPalette => Boolean(p));
  }, [selectedIds, savedPalettes]);

  return (
    <div className="space-y-6">
      {/* Search and filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            aria-label="Search saved palettes"
            placeholder="Search palettes, paints or hex codes"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-gray-800/40 border-white/10"
          />
        </div>
        <select
          aria-label="Filter saved palettes"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          className="h-10 rounded-lg border border-white/10 bg-gray-900 px-3 text-sm text-slate-200"
        >
          <option value="all">All palettes</option>
          <option value="public">Public</option>
          <option value="private">Private</option>
          <option value="versions">Multiple versions</option>
        </select>
      </div>

      {/* Multi-select action bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant={selectionMode ? "secondary" : "outline"}
            className="flex items-center gap-2"
            onClick={() => {
              if (selectionMode) exitSelectionMode();
              else setSelectionMode(true);
            }}
          >
            {selectionMode ? (
              <X className="h-4 w-4" />
            ) : (
              <Layers className="h-4 w-4" />
            )}
            <span>
              {selectionMode ? "Cancel selection" : "Select palettes"}
            </span>
          </Button>
          {selectionMode && (
            <div className="text-xs text-slate-400">
              {selectedIds.length} selected
            </div>
          )}
        </div>

        {selectionMode && (
          <Button
            onClick={() => setIsShareSetOpen(true)}
            disabled={selectedIds.length === 0}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 ring-1 ring-blue-400/40 text-white"
          >
            <Check className="h-4 w-4" />
            Share selected
          </Button>
        )}
      </div>

      {/* Palettes section */}
      {filtering ? (
        // When searching, show flat list of palettes
        filteredPalettes.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            <AnimatePresence>
              {filteredPalettes.map((palette) => (
                <div key={palette.id} className="h-full">
                  <PaletteCard
                    palette={palette}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    onVisualize={handleVisualize}
                    isEditing={palette.id === editingPaletteId}
                    selectionMode={selectionMode}
                    isSelected={isSelected(palette.id)}
                    onToggleSelected={toggleSelected}
                  />
                </div>
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="bg-gray-800/60 p-4 rounded-full mb-4">
              <Palette className="h-8 w-8 text-slate-400" />
            </div>
            <h3 className="text-lg font-medium text-white mb-1">
              No palettes found
            </h3>
            <p className="text-slate-400 max-w-md">
              Try a different search or filter.
            </p>
            <Button
              variant="outline"
              className="mt-3"
              onClick={() => { setSearchQuery(""); setFilter("all"); }}
            >
              Clear filters
            </Button>
          </div>
        )
      ) : (
        // When not searching, show the folder organization
        <div className="space-y-4">
          <FolderSection
            onEdit={handleEdit}
            onDelete={handleDelete}
            onVisualize={handleVisualize}
            selectionMode={selectionMode}
            isSelected={isSelected}
            onToggleSelected={toggleSelected}
          />
        </div>
      )}

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="bg-gray-900 rounded-lg p-6 max-w-md w-full mx-4 shadow-2xl border-2 border-white/10"
          >
            <h3 className="text-xl font-bold text-white mb-2">
              Delete Palette
            </h3>
            <p className="text-slate-400 mb-6">
              Are you sure you want to delete this palette? This action cannot
              be undone.
            </p>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmDelete(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={confirmDeletePalette}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                Delete
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {paletteToLoad && (
        <PaletteLoadConfirmDialog
          isOpen={isConfirmDialogOpen}
          onClose={handleCancel}
          onConfirm={handleConfirm}
          paletteToLoad={paletteToLoad}
        />
      )}

      <ShareSetDialog
        open={isShareSetOpen}
        onOpenChange={(open) => {
          setIsShareSetOpen(open);
          if (!open) exitSelectionMode();
        }}
        palettes={selectedPalettes}
      />

      <VersionHistoryDialog />
    </div>
  );
}
