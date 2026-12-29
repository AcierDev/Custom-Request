"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Box, ChevronRight, Loader2, LogIn, LogOut, Save, UserRound } from "lucide-react";
import { PaletteLoadConfirmDialog } from "@/components/PaletteLoadConfirmDialog";
import { StudioLoading } from "@/components/StudioBrand";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { usePaletteLoadConfirm } from "@/hooks/usePaletteLoadConfirm";
import { appPath } from "@/lib/appPaths";
import { useAuth } from "@/lib/auth-context";
import { isLegacyEmailProfile } from "@/lib/studioNavigation";
import { filterAndSortPalettesByRecentOpen } from "@/lib/paletteRecency";
import { isSandboxMode } from "@/lib/sandboxMode";
import { useCustomStore, type SavedPalette } from "@/store/customStore";

function CurrentDesign() {
  const design = useCustomStore((state) => state.selectedDesign);
  const dimensions = useCustomStore((state) => state.dimensions);
  const palette = useCustomStore((state) =>
    state.savedPalettes.find((entry) => entry.id === state.editingPaletteId),
  );
  const standaloneCount = useCustomStore((state) => state.viewerVersions.length);
  // Match the active branch shown by the viewer's version switcher.
  const version = palette?.versions?.find((entry) => entry.id === palette.currentVersionId)
    ?? palette?.versions?.at(-1);
  const count = version ? (version.viewerVersions?.length ?? 0) : standaloneCount;

  return (
    <Link
      href="/viewer"
      className="group mt-6 flex items-center gap-4 rounded-2xl border border-sky-200/15 bg-[#1b283a] p-4 transition-colors hover:border-sky-200/40 sm:p-5"
    >
      <Box aria-hidden className="hidden size-6 shrink-0 text-sky-200 sm:block" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-slate-300">Current design</p>
        <h2 className="mt-1 truncate text-lg font-semibold text-white">{palette?.name || design}</h2>
        <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-slate-300">
          <span>{dimensions.width} × {dimensions.height} squares</span>
          <span>{count} viewer {count === 1 ? "version" : "versions"}</span>
        </p>
      </div>
      <span className="inline-flex items-center gap-2 text-sm font-medium text-sky-200 group-hover:text-white">
        <span className="sr-only sm:not-sr-only">Open 3D viewer</span>
        <ArrowRight aria-hidden className="size-5" />
      </span>
    </Link>
  );
}

function SavedPalettes() {
  const router = useRouter();
  const palettes = useCustomStore((state) => state.savedPalettes);
  const loadPalette = useCustomStore((state) => state.loadPaletteForEditing);
  const recent = useMemo(
    () => filterAndSortPalettesByRecentOpen(palettes, "").slice(0, 3),
    [palettes],
  );
  const { paletteToLoad, requestPaletteLoad, handleConfirm, handleCancel } = usePaletteLoadConfirm();

  const openPalette = (palette: SavedPalette) => {
    const edit = () => router.push("/palette?tab=create");
    requestPaletteLoad({ type: "saved", id: palette.id, name: palette.name }, () => {
      loadPalette(palette.id);
      edit();
    }, edit);
  };

  return (
    <section aria-labelledby="profile-palettes" className="mt-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="profile-palettes" className="font-semibold tracking-tight text-white sm:text-lg">
          Saved palettes <span className="ml-1 text-slate-400">{palettes.length}</span>
        </h2>
        <Link href="/palette?tab=saved" className="inline-flex min-h-11 items-center gap-1 text-sm text-sky-200 hover:underline">
          View all <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      {recent.length ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {recent.map((palette) => (
            <button
              key={palette.id}
              type="button"
              className="group min-w-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.025] text-left transition-colors hover:border-sky-200/35 hover:bg-white/5"
              onClick={() => openPalette(palette)}
              aria-label={"Edit palette " + palette.name}
            >
              <span aria-hidden className="flex h-6 sm:h-10">
                {palette.colors.map((color, index) => (
                  <span key={index} className="flex-1" style={{ backgroundColor: color.hex }} />
                ))}
              </span>
              <span className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                <span className="truncate font-medium text-white">{palette.name}</span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-slate-400 group-hover:text-white" />
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl border border-dashed border-white/15 px-4 py-2 text-sm">
          <p className="text-slate-300">No saved palettes yet.</p>
          <Link href="/palette?tab=create" className="inline-flex min-h-11 items-center gap-2 text-sky-200 hover:underline">
            Create a palette <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      )}
      {paletteToLoad && (
        <PaletteLoadConfirmDialog
          isOpen
          onClose={handleCancel}
          onConfirm={handleConfirm}
          paletteToLoad={paletteToLoad}
        />
      )}
    </section>
  );
}

function SaveControls({ guest }: { guest: boolean }) {
  const save = useCustomStore((state) => state.saveToDatabase);
  const autoSave = useCustomStore((state) => state.autoSaveEnabled);
  const setAutoSave = useCustomStore((state) => state.setAutoSaveEnabled);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; text: string } | null>(null);
  const [preview] = useState(isSandboxMode);

  if (preview) {
    return <p role="status" className="mt-5 text-sm text-sky-200">Preview mode is on. Saving is disabled in this tab.</p>;
  }

  const saveNow = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (!(await save())) throw new Error("Save failed");
      // The store also changes lastSaved on load and local edits. Report only
      // successful manual saves here.
      const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      setFeedback({
        success: true,
        text: guest ? "Saved in this browser at " + time : "Account synced at " + time,
      });
    } catch {
      setFeedback({
        success: false,
        text: guest
          ? "Couldn’t save. Check your browser’s storage settings and try again."
          : "Couldn’t save to your account. Check your connection and try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-3">
          <Switch id="profile-autosave" checked={autoSave} onCheckedChange={setAutoSave}
            className="data-[state=checked]:bg-sky-200 data-[state=unchecked]:bg-slate-500" />
          <label htmlFor="profile-autosave" className="cursor-pointer py-3 text-sm text-slate-200">
            Autosave in this session
          </label>
        </div>
        <Button type="button" onClick={saveNow} disabled={saving}
          className="h-11 w-full rounded-xl bg-[#f7f4ee] text-slate-950 hover:bg-white sm:w-auto">
          {saving ? <Loader2 aria-hidden className="animate-spin" /> : <Save aria-hidden />}
          {saving ? "Saving…" : "Save now"}
        </Button>
      </div>
      <div role="status" className="text-sm">
        {feedback && <p className={feedback.success ? "mt-2 text-sky-200" : "mt-2 text-amber-200"}>{feedback.text}</p>}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user, signOut, isLoading, isGuest } = useAuth();
  if (isLoading || (!user && !isGuest)) return <StudioLoading />;

  const name = user ? user.name?.trim() || "Everwood account" : "Guest";
  const legacyEmail = isLegacyEmailProfile(user);
  const initials = name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();

  return (
    <div className="mx-auto max-w-3xl px-5 pb-8 pt-5 sm:px-8 sm:pt-10 lg:pt-12">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">Profile</h1>
        <Link href="/welcome" className="inline-flex min-h-11 items-center gap-2 text-sm text-sky-200 hover:underline">
          Design Studio <ArrowRight aria-hidden className="size-4" />
        </Link>
      </header>

      <section aria-label="Account and saving" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:mt-7 sm:p-6">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-4">
          <Avatar aria-hidden className="size-12 ring-1 ring-white/10">
            {user?.image && <AvatarImage src={appPath(user.image)} alt="" />}
            <AvatarFallback className="bg-sky-200/10 font-semibold text-sky-200">
              {user ? initials : <UserRound className="size-5" />}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-semibold text-white">{name}</h2>
            <p className="break-words text-sm text-slate-300">{user ? user.email : "This browser only"}</p>
          </div>
          {user ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="col-span-2 h-11 rounded-xl border-white/15 bg-transparent text-slate-200 sm:col-span-1">
                  <LogOut aria-hidden /> Sign out
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Sign out of Everwood?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {legacyEmail
                      ? "This older email session won’t reopen when you sign in again. Export your palettes and copy any design links you want to keep first."
                      : "Save any changes you want to keep before signing out on this device."}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={signOut}>Sign out</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <Button asChild variant="outline" className="col-span-2 h-11 rounded-xl border-white/15 bg-transparent text-sky-200 sm:col-span-1">
              <Link href="/sign-in"><LogIn aria-hidden /> Sign in</Link>
            </Button>
          )}
        </div>
        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          {legacyEmail
            ? <>This older email session won’t reopen after sign-out. <Link className="text-sky-200 underline" href="/palette?tab=saved">Export your palettes</Link> and copy your design links first.</>
            : user
            ? "Sign in with the same account on another device to open your saved work."
            : "Guest designs and palettes stay in this browser. Clearing site data removes them."}
        </p>
        <SaveControls key={user?.id ?? "guest"} guest={!user} />
      </section>

      <CurrentDesign />
      <SavedPalettes />
    </div>
  );
}
