"use client";

import { useState, useEffect } from "react";
import { useCustomStore } from "@/store/customStore";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { ImageUploader } from "./ImageUploader";
import { loadExtractableFile } from "./fileUpload";
import { ImageColorPicker } from "./ImageColorPicker";
import { recommendationSize } from "./photoPicker";
import { matchesSwatchStrip, recommendPhotoColors } from "./recommendPhotoColors";
import { DESIGN_COLORS } from "@/typings/color-maps";
import { ItemDesigns } from "@/typings/types";
import { ExtractedColorsList } from "./ExtractedColorsList";
import { DominantColorsPicker } from "./DominantColorsPicker";
import {
  Upload,
  Palette,
  Trash2,
  Plus,
  Sparkles,
  Loader2,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { appPath } from "@/lib/appPaths";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🎨 DOMINANT COLOR EXTRACTION                                          ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

// Decode an image data URL, sample its pixels, and return the most common
// colors (most frequent first). Runs off a throwaway canvas so it doesn't
// depend on anything being mounted in the DOM.
type ColorResult = { colors: string[]; design?: ItemDesigns };
const extractDominantColors = (url: string): Promise<ColorResult> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const sample = recommendationSize({ width: img.naturalWidth, height: img.naturalHeight });
        canvas.width = sample.width;
        canvas.height = sample.height;
        const ctx = canvas.getContext("2d");
        // A zero-dimension image (e.g. a dimensionless SVG that still fires
        // onload) would make getImageData throw — treat it as "no colors"
        // so it lands on the empty state, not the error toast.
        if (!ctx || canvas.width === 0 || canvas.height === 0) {
          resolve({ colors: [] });
          return;
        }
        // Sample real pixels across both axes. Reading a full camera image
        // into a second RGBA buffer can exceed a phone's available memory.
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

        for (const design of Object.values(ItemDesigns)) {
          if (design === ItemDesigns.Custom) continue;
          const swatches = Object.values(DESIGN_COLORS[design]);
          if (matchesSwatchStrip(data, canvas.width, swatches)) {
            const colors = [...new Set(swatches.map(s => s.hex.toLowerCase()))];
            resolve({ colors, design });
            return;
          }
        }
        resolve({ colors: recommendPhotoColors(data) });
      } catch (error) {
        reject(error);
      }
    };
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = appPath(url);
  });

export function ImageColorExtractor({ onOpenDesign }: {
  onOpenDesign: (design: ItemDesigns) => void;
}) {
  const {
    addCustomColor,
    customPalette,
    imageExtractor,
    setImageExtractorImage,
    setImageExtractorResult,
    setImageExtractorPickedColors,
    setImageExtractorSelectedAutoColors,
  } = useCustomStore();

  // The image and the colors derived from it live in the store so a pasted
  // or uploaded photo survives tab switches and route changes within a
  // session (see ImageExtractorSession). `extractedColors` is the list of
  // hand-picked eyedropper colors.
  const {
    image,
    extractedFrom,
    dominantColors,
    stripDesign,
    pickedColors: extractedColors,
    selectedAutoColors,
  } = imageExtractor;

  // Ephemeral swatch-editor state — fine to reset on navigation, so it
  // stays local to the component.
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [colorName, setColorName] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);

  // Clear the ephemeral swatch editor whenever the image itself changes.
  useEffect(() => {
    setSelectedColor(null);
    setColorName("");
  }, [image]);

  // Auto-extract the most common colors when a new image is loaded, so
  // recommendations are ready without extra clicks. Skips re-running when
  // returning to the tab with an already-processed image (`extractedFrom`
  // marks which image `dominantColors` came from).
  useEffect(() => {
    if (!image || image === extractedFrom) return;

    let cancelled = false;
    setIsExtracting(true);
    extractDominantColors(image)
      .then(({ colors, design }) => {
        if (cancelled) return;
        // This store update changes `extractedFrom`, which cleans up this
        // effect. Clear the local loading state before triggering that cleanup.
        setIsExtracting(false);
        setImageExtractorResult(image, colors, design);
      })
      .catch((error) => {
        if (cancelled) return;
        setIsExtracting(false);
        console.error("Error extracting colors:", error);
        toast.error("Couldn't read colors from that image.");
      });

    return () => {
      cancelled = true;
    };
  }, [image, extractedFrom, setImageExtractorResult]);

  // Paste an image straight from the clipboard (e.g. a screenshot) while
  // the Photo tab is open. Only acts on image clipboard items, so pasting
  // text into the color-name field is left alone. Pasting replaces the
  // current image so you can swap without clicking "Upload New Image".
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void loadExtractableFile(file)
              .then((imageDataUrl) => {
                setImageExtractorImage(imageDataUrl);
                toast.success("Image pasted!");
              })
              .catch((error) => {
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "Could not read that image.",
                );
              });
          }
          return;
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [setImageExtractorImage]);

  const handleImageUpload = (imageDataUrl: string) => {
    setImageExtractorImage(imageDataUrl);
  };

  const handleColorExtraction = (hex: string) => {
    if (!extractedColors.includes(hex)) {
      setImageExtractorPickedColors([...extractedColors, hex]);
    }
    setSelectedColor(hex);
  };

  const alreadyAdded = (hex: string) => customPalette.some(c => c.hex.toLowerCase() === hex.toLowerCase());

  const handleAddToPalette = () => {
    if (selectedColor) {
      addCustomColor(selectedColor, colorName);
      toast.success("Color added to palette!");
      setColorName("");
    }
  };

  const handleAddAllToPalette = () => {
    if (extractedColors.length === 0) {
      toast.error("No colors to add!");
      return;
    }

    const missing = extractedColors.filter(hex => !alreadyAdded(hex));
    if (!missing.length) return toast.info("All picked colors are already in your palette.");
    missing.forEach(hex => addCustomColor(hex));
    toast.success(`Added ${missing.length} ${missing.length === 1 ? "color" : "colors"} to your palette.`);
  };

  const handleRemoveColor = (hex: string) => {
    setImageExtractorPickedColors(
      extractedColors.filter((color) => color !== hex)
    );
    if (selectedColor === hex) {
      setSelectedColor(null);
      setColorName("");
    }
  };

  const handleClearColors = () => {
    setImageExtractorPickedColors([]);
    setSelectedColor(null);
    setColorName("");
  };

  //╔═══╗ ══════════════════════════════════════════════════════════════ ╔═══╗
  //║ Recommended colors (multi-select)                                   ║
  //╚═══╝ ══════════════════════════════════════════════════════════════ ╚═══╝

  const toggleAutoColor = (hex: string) => {
    setImageExtractorSelectedAutoColors(
      selectedAutoColors.includes(hex)
        ? selectedAutoColors.filter((c) => c !== hex)
        : [...selectedAutoColors, hex]
    );
  };

  // Recommended colors already in the palette aren't selectable — only the
  // remaining ones count toward "Select all".
  const selectableDominant = dominantColors.filter(
    (hex) => !alreadyAdded(hex)
  );
  const allAutoSelected =
    selectableDominant.length > 0 &&
    selectedAutoColors.length === selectableDominant.length;

  const toggleSelectAllAuto = () => {
    setImageExtractorSelectedAutoColors(
      allAutoSelected ? [] : [...selectableDominant]
    );
  };

  const handleAddRecommended = () => {
    if (selectedAutoColors.length === 0) {
      toast.error("Pick at least one color to add.");
      return;
    }
    const toAdd = selectedAutoColors.filter(
      (hex) => !alreadyAdded(hex)
    );
    if (toAdd.length === 0) {
      toast.info("Those colors are already in your palette.");
      setImageExtractorSelectedAutoColors([]);
      return;
    }
    toAdd.forEach((hex) => addCustomColor(hex));
    toast.success(
      `Added ${toAdd.length} color${toAdd.length > 1 ? "s" : ""} to palette!`
    );
    setImageExtractorSelectedAutoColors([]);
  };

  return (
    <Card className="rounded-2xl border-white/10 bg-[#131d2c]">
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 p-4 pb-3 sm:px-5">
        <CardTitle className="text-base font-semibold text-white sm:text-lg">
          {image ? "Pick colors" : "Colors from a photo or PDF"}
        </CardTitle>
        {image && <Button variant="ghost" onClick={() => setImageExtractorImage(null)} className="h-9 gap-2 rounded-lg bg-white/5 px-2 text-xs text-slate-200">
          <Upload className="size-4" /> New file
        </Button>}
      </CardHeader>

      <CardContent className="space-y-4 p-3 pt-0 sm:p-5 sm:pt-0">
        {!image ? (
          <ImageUploader onImageUpload={handleImageUpload} />
        ) : (
          <div className="space-y-8">
            {stripDesign && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-300/20 bg-sky-200/5 p-3">
                <div>
                  <h3 className="font-medium text-white">{stripDesign}</h3>
                  <p className="text-sm text-slate-300">Official palette · {Object.keys(DESIGN_COLORS[stripDesign]).length} swatches in order</p>
                </div>
                <Button onClick={() => onOpenDesign(stripDesign)} className="bg-sky-200 text-slate-950 hover:bg-sky-100">
                  Use full palette
                </Button>
              </div>
            )}
            {/* Manual picker — sample a pixel or an averaged image area. */}
            <div className="space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:gap-5">
                <div className="min-w-0 flex-1">
                  <ImageColorPicker
                    imageUrl={image}
                    onColorSelect={handleColorExtraction}
                    selectedColor={selectedColor}
                  />
                </div>

                <div className="flex w-full flex-col gap-3 md:w-64">
                  <ExtractedColorsList
                    colors={extractedColors}
                    selectedColor={selectedColor}
                    onColorSelect={setSelectedColor}
                    onColorRemove={handleRemoveColor}
                  />

                  {selectedColor && (
                    <div className="order-first space-y-3 rounded-xl border border-white/10 p-3">
                      <div className="flex items-center gap-2">
                        <div
                          className="h-8 w-8 rounded-md border border-white/10"
                          style={{ backgroundColor: selectedColor }}
                        />
                        <div className="font-mono text-sm">{selectedColor}</div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="color-name">Color name (optional)</Label>
                        <Input
                          id="color-name"
                          value={colorName}
                          onChange={(e) => setColorName(e.target.value)}
                          placeholder="e.g. Sky Blue"
                        />
                      </div>

                      <Button
                        onClick={handleAddToPalette}
                        className="w-full bg-blue-600 text-white ring-1 ring-blue-400/40 hover:bg-blue-500"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        {alreadyAdded(selectedColor) ? "Add another copy" : "Add picked color"}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Recommended colors — most common in the image, auto-grabbed */}
            <div className="space-y-3 border-t border-white/10 pt-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-blue-300" />
                  <h3 className="text-sm font-medium text-white">
                    Recommended colors
                  </h3>
                </div>
                {dominantColors.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleSelectAllAuto}
                    className="text-xs text-blue-300 hover:text-blue-200"
                  >
                    {allAutoSelected ? "Clear" : "Select all"}
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-400">
                {stripDesign ? "Pick individual colors from this palette." : "Choose colors from your image to add to your palette."}
              </p>

              {isExtracting ? (
                <div className="flex items-center justify-center rounded-lg border border-white/10 p-6 text-sm text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Finding colors…
                </div>
              ) : dominantColors.length > 0 ? (
                <div className="space-y-4">
                  <DominantColorsPicker
                    colors={dominantColors}
                    selectedColors={selectedAutoColors}
                    addedColors={customPalette.map((c) => c.hex)}
                    onToggle={toggleAutoColor}
                  />
                  <Button
                    onClick={handleAddRecommended}
                    disabled={selectedAutoColors.length === 0}
                    className="bg-blue-600 text-white ring-1 ring-blue-400/40 hover:bg-blue-500"
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    {selectedAutoColors.length > 0
                      ? `Add ${selectedAutoColors.length} to palette`
                      : "Add selected colors"}
                  </Button>
                </div>
              ) : (
                <div className="rounded-lg border border-white/10 p-4 text-center text-sm text-slate-400">
                  No colors found in this image.
                </div>
              )}
            </div>

            {extractedColors.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={handleClearColors}
                    className="border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/30 dark:text-red-400 dark:hover:bg-red-900/20"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Clear Picked
                  </Button>

                  <Button
                    onClick={handleAddAllToPalette}
                    className="bg-blue-600 text-white ring-1 ring-blue-400/40 hover:bg-blue-500"
                  >
                    <Palette className="mr-2 h-4 w-4" />
                    Add All Picked
                  </Button>
                </div>
            )}
          </div>
        )}
      </CardContent>

      {image && (
        <CardFooter className="flex flex-col gap-2 border-t border-white/10 pt-4 text-sm sm:flex-row sm:justify-between">
          <div className="text-sm text-slate-400">
            Tap or click the image to pick another color.
          </div>
          <div className="text-sm text-slate-400">
            {extractedColors.length} picked · {selectedAutoColors.length}/
            {dominantColors.length} recommended
          </div>
        </CardFooter>
      )}
    </Card>
  );
}
