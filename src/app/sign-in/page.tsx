"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, ArrowLeft, CheckCircle2, Facebook, Loader2, Mail } from "lucide-react";
import { StudioBrand, StudioLoading } from "@/components/StudioBrand";
import { useAuth } from "@/lib/auth-context";
import { readDestination, takeDestination } from "@/lib/studioNavigation";
import { DESIGN_IMAGES, DESIGN_COLORS } from "@/typings/color-maps";
import { ItemDesigns } from "@/typings/types";

const EXAMPLES = [ItemDesigns.Coastal, ItemDesigns.Nevada, ItemDesigns.Timberline, ItemDesigns.Tidal];
const ERROR_MESSAGES: Record<string, string> = {
  invalid_token: "This sign-in link has expired or was already used. Request a new link below.",
  no_token: "The sign-in link is incomplete. Request a new one below.",
  facebook_auth_error: "Facebook sign-in didn’t finish. Try again or use email.",
  default: "Sign-in didn’t finish. Try again or continue as a guest.",
};
const control = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-wait disabled:opacity-60";
const secondary = control + " border border-white/15 bg-white/[0.035] hover:bg-white/[0.09]";

function ArtworkExamples() {
  const [index, setIndex] = useState(0);
  const design = EXAMPLES[index];
  return (
    <figure aria-label="Examples of Everwood art" className="relative isolate overflow-hidden bg-[#273242] h-[clamp(9rem,23svh,16rem)] md:h-auto">
      <img
        src={DESIGN_IMAGES[design]}
        alt={design + " wood wall art"}
        className="absolute inset-0 size-full object-cover"
        fetchPriority="high"
      />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-5 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-5 pb-4 pt-10 md:p-8 md:pt-24">
        <figcaption className="min-w-0 text-white" aria-live="polite" aria-atomic="true">
          <div className="text-sm font-medium tracking-tight md:text-xl">{design}</div>
          <div aria-hidden className="mt-2 flex h-2 w-36 overflow-hidden rounded-sm ring-1 ring-inset ring-white/10 md:h-3 md:w-44">
            {Object.values(DESIGN_COLORS[design]).map((color, idx) => (
              <span key={idx} className="flex-1" style={{ backgroundColor: color.hex }} />
            ))}
          </div>
        </figcaption>
        <div className="flex shrink-0 gap-2">
          {[-1, 1].map(step => {
            const Icon = step === 1 ? ArrowRight : ArrowLeft;
            return (
              <button
                key={step}
                type="button"
                aria-label={step === 1 ? "Next artwork" : "Previous artwork"}
                onClick={() => setIndex(current => (current + step + EXAMPLES.length) % EXAMPLES.length)}
                className="grid size-11 place-items-center rounded-full border border-white/35 bg-black/25 text-white backdrop-blur-sm hover:bg-black/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <Icon className="size-4" />
              </button>
            );
          })}
        </div>
      </div>
    </figure>
  );
}

type Method = "email" | "google" | "facebook" | "guest";

function SignInContent() {
  const { signIn, isLoading, continueAsGuest, user, isGuest } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [destination, setDestination] = useState<string | null>(null);
  const [pending, setPending] = useState<Method | null>(null);
  const navigating = useRef(false);
  const busy = isLoading || !!pending || !!user;

  useEffect(() => {
    const code = search.get("error");
    if (code) setError(ERROR_MESSAGES[code] || ERROR_MESSAGES.default);
    setDestination(readDestination());
  }, [search]);

  useEffect(() => {
    if (!user || navigating.current) return;
    navigating.current = true;
    router.replace(takeDestination());
  }, [user, router]);

  async function proceed(method: Method) {
    if (busy) return;
    setError(null);
    setPending(method);
    try {
      if (method === "guest") {
        continueAsGuest();
        return;
      }
      await signIn(method, email.trim());
      if (method === "email") {
        setSent(true);
        setPending(null);
      }
    } catch {
      setError(method === "email"
        ? "We couldn’t send that link. Check your email address and try again."
        : method === "guest" ? "Allow storage in this browser to use guest mode." : ERROR_MESSAGES.default);
      setPending(null);
    }
  }

  const requestLink = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (email.trim()) void proceed("email");
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-0 sm:p-6">
      <div className="grid w-full min-h-dvh max-w-[1060px] overflow-hidden sm:min-h-0 bg-[#121a28] shadow-2xl shadow-black/25 sm:rounded-3xl sm:border sm:border-white/10 md:grid-cols-[1.15fr_minmax(365px,1fr)]">
        <ArtworkExamples />
        <div className="flex flex-col justify-center px-6 py-6 sm:p-9 lg:p-12">
          <StudioBrand />
          <h1 className="mt-6 text-[1.8rem] font-semibold leading-tight tracking-[-0.04em] text-white lg:mt-10 lg:text-[2.1rem]">
            Design your wood art
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {destination
              ? "Sign in or continue as a guest to open your link."
              : "Choose a palette and preview the art on your wall."}
          </p>
          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-rose-400/25 bg-rose-400/10 p-3 text-sm text-rose-100">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={() => void proceed("guest")}
            disabled={busy}
            className={control + " mt-6 w-full bg-[#f6f2ea] text-slate-950 hover:bg-white"}
          >
            {isGuest ? "Return to guest workspace" : "Continue as Guest"}
            {pending === "guest" ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
          </button>
          <p className="mt-2 text-center text-xs leading-5 text-slate-400">
            Guest designs stay in this browser.
          </p>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-300">
            <span className="h-px flex-1 bg-white/15" />
            Sign in to save across devices
            <span className="h-px flex-1 bg-white/15" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button disabled={busy} className={secondary} onClick={() => void proceed("google")}>
              {pending === "google" ? <Loader2 className="size-4 animate-spin" /> : (
                <svg aria-hidden className="size-4" viewBox="0 0 24 24">
                  <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  fill="#4285F4"
                  />
                  <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                  />
                  <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                  />
                  <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                  />
                  <path d="M1 1h22v22H1z" fill="none" />
                  </svg>
              )}
              Google
            </button>
            <button disabled={busy} className={secondary} onClick={() => void proceed("facebook")}>
              {pending === "facebook" ? <Loader2 className="size-4 animate-spin" /> : <Facebook aria-hidden className="size-4 fill-[#3885ff] text-[#3885ff]" />}
              Facebook
            </button>
          </div>

          {sent ? (
            <div role="status" className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-4 text-sm leading-6">
              <p className="flex items-center gap-2 font-medium text-emerald-100"><CheckCircle2 className="size-4" /> Check your inbox</p>
              <p className="mt-1 break-words text-slate-200">We sent a sign-in link to {email.trim()}.</p>
              <button onClick={() => setSent(false)} className="mt-2 text-sm underline underline-offset-4">Use another email or resend</button>
            </div>
          ) : (
            <form onSubmit={requestLink} className="mt-5 space-y-2">
              <label htmlFor="studio-email" className="block text-sm font-medium">Email address</label>
              <input
                id="studio-email" name="email" autoComplete="email" type="email" placeholder="name@example.com"
                value={email} onChange={event => setEmail(event.target.value)} required disabled={busy}
                className="h-11 w-full rounded-xl border border-white/15 bg-slate-950/30 px-3 text-base text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none focus:ring-1 focus:ring-sky-300 sm:text-sm"
              />
              <button type="submit" disabled={busy} className={secondary + " w-full"}>
                {pending === "email" ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
                Email me a sign-in link
              </button>
            </form>
          )}
          <p className="mt-6 text-balance text-center text-xs leading-5 text-slate-400">
            By continuing, you agree to the{" "}
            <Link className="whitespace-nowrap text-slate-200 underline underline-offset-2" href="/terms-of-service">Terms of Service</Link>
            {" "}and{" "}
            <Link className="whitespace-nowrap text-slate-200 underline underline-offset-2" href="/privacy-policy">Privacy Policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function SignIn() {
  return <Suspense fallback={<StudioLoading />}><SignInContent /></Suspense>;
}
