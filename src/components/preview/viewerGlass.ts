export const VIEWER_GLASS_SURFACE_CLASS =
  "relative overflow-hidden rounded-[1.4rem] border border-white/[0.22] bg-[linear-gradient(145deg,rgba(255,255,255,0.16)_0%,rgba(40,48,64,0.58)_38%,rgba(9,13,22,0.48)_100%)] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.24),inset_0_-1px_0_rgba(255,255,255,0.05)] backdrop-blur-[28px] backdrop-saturate-[185%]";

// Mirror artworkFrame.ts so the artwork stays visible while adjusting a
// control. Short landscape screens get a side panel instead of a full sheet.
export const ARTWORK_OPTIONS_PANEL =
  "fixed inset-x-0 bottom-0 z-50 mx-auto h-[52dvh] max-w-xl overflow-hidden rounded-t-[1.4rem] pb-[env(safe-area-inset-bottom)] data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-8 [@media(min-width:540px)_and_(max-height:539px)]:left-auto [@media(min-width:540px)_and_(max-height:539px)]:h-dvh [@media(min-width:540px)_and_(max-height:539px)]:w-[clamp(296px,45vw,360px)] [@media(min-width:540px)_and_(max-height:539px)]:rounded-none";

export const VIEWER_GLASS_SHEET_CLASS =
  "fixed inset-x-2 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 max-h-[76dvh] overflow-hidden rounded-[1.6rem] border border-white/[0.24] bg-[linear-gradient(145deg,rgba(255,255,255,0.18)_0%,rgba(35,43,58,0.68)_40%,rgba(8,12,21,0.56)_100%)] shadow-[0_28px_90px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.24)] backdrop-blur-[32px] backdrop-saturate-[190%]";

export const VIEWER_GLASS_HEADER_CLASS =
  "relative flex items-center justify-between gap-3 border-b border-white/[0.13] bg-[linear-gradient(180deg,rgba(255,255,255,0.13),rgba(255,255,255,0.045))] px-4 pb-3 pt-5 backdrop-blur-[30px]";

export const VIEWER_GLASS_ACTION_CLASS =
  "border border-white/[0.22] bg-white/[0.10] text-slate-100 shadow-[0_12px_36px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-[24px] backdrop-saturate-[180%] transition-colors hover:border-white/[0.34] hover:bg-white/[0.16]";

export const VIEWER_GLASS_BACKDROP_CLASS =
  "fixed inset-0 z-40 bg-slate-950/15 backdrop-blur-[2px]";
