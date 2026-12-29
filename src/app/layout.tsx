"use client";

import localFont from "next/font/local";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import "./globals.css";
import { Navbar } from "@/components/navbar";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth-context";
import { AuthContextProvider } from "@/components/AuthContextProvider";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { APP_BASE_PATH, appPath } from "@/lib/appPaths";

const CUSTOM_SPEED_INSIGHTS_PROPS = APP_BASE_PATH
  ? {
      scriptSrc: appPath("/_vercel/speed-insights/script.js"),
      endpoint: appPath("/_vercel/speed-insights/vitals"),
    }
  : {};

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const STUDIO_TITLES: Record<string, string> = {
  "/": "Everwood Design Studio",
  "/welcome": "Design Studio · Everwood",
  "/sign-in": "Sign in · Everwood",
  "/palette": "Color Studio · Everwood",
  "/viewer": "3D Viewer · Everwood",
  "/room-photo": "Your room · Everwood",
  "/profile": "Your workspace · Everwood",
  "/import": "Import · Everwood",
  "/privacy-policy": "Privacy policy · Everwood",
  "/terms-of-service": "Terms of service · Everwood",
};

function StudioTitle() {
  const path = usePathname();
  const title = path.startsWith("/shared/") ? "Shared artwork · Everwood" : STUDIO_TITLES[path];
  return title ? <title>{title}</title> : null;
}

function LayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const segment = useSelectedLayoutSegment();

  if (segment === "mechitza") {
    return (
      <>
        <SpeedInsights {...CUSTOM_SPEED_INSIGHTS_PROPS} />
        {children}
      </>
    );
  }

  // Public shared-design / set links are a standalone, full-bleed gallery
  // experience for recipients who often have no account — no app navbar,
  // no sidebar offset, no desktop-only mobile warning.
  if (pathname?.startsWith("/shared")) {
    return (
      <div className="h-dvh w-full overflow-hidden bg-gray-900 text-gray-100">
        <SpeedInsights {...CUSTOM_SPEED_INSIGHTS_PROPS} />
        {children}
      </div>
    );
  }

  // Visitors need the studio navigation once they can use it. The entry
  // and provider screens own their full viewport, including on short phones.
  if (pathname === "/" || pathname === "/sign-in" || pathname.startsWith("/auth/")) {
    return (
      <main className="min-h-dvh bg-[#0c111b] text-slate-100">
        <SpeedInsights {...CUSTOM_SPEED_INSIGHTS_PROPS} />
        {children}
      </main>
    );
  }

  // Sidebar is permanently collapsed, so content always clears the
  // collapsed-width rail.
  return (
    <div className="flex h-dvh overflow-hidden bg-gray-900 text-gray-100">
      <SpeedInsights {...CUSTOM_SPEED_INSIGHTS_PROPS} />
      <Navbar />
      <div className="min-w-0 flex-1 overflow-auto no-scrollbar">
        <div className="flex h-full min-h-0 flex-col pt-14 lg:ml-[var(--desktop-nav-rail-width)] lg:pt-0">
          <main className="min-h-0 w-full flex-1 pb-[env(safe-area-inset-bottom)]">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="dark"
      style={{ colorScheme: "dark" }}
      suppressHydrationWarning
    >
      <head><StudioTitle /></head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-gray-900 text-gray-100`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          forcedTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <AuthProvider>
            <AuthContextProvider>
              <Toaster richColors theme="dark" position="top-right" />
              <LayoutContent>{children}</LayoutContent>
            </AuthContextProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
