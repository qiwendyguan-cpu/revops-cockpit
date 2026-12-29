import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { Suspense } from "react";
import { ScrollToHash } from "@/components/ScrollToHash";
import { TourBar } from "@/components/TourBar";
import { Breadcrumb, MobileNav, Nav } from "@/components/Nav";
import { CURRENT_QUARTER, weekOfQuarter } from "@/lib/metrics";
import { shortDate } from "@/lib/format";
import { SNAPSHOT } from "@/lib/metrics";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "RevOps Cockpit", template: "%s · RevOps Cockpit" },
  description: "Pipeline, forecast, capacity and quota planning for a fictional SaaS company (synthetic data).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Skip to content
        </a>
        <div className="flex min-h-screen">
          <Nav />
          <div className="min-w-0 flex-1">
            {/* Top bar: breadcrumb on the left, data context on the right */}
            <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-black/[.06] bg-white/90 px-4 backdrop-blur sm:px-8">
              <MobileNav />
              <Breadcrumb />
              <div className="ml-auto flex shrink-0 items-center gap-2 text-xs text-ink-2">
                <span className="hidden md:inline">
                  As of {shortDate(SNAPSHOT)} · week {weekOfQuarter()} of {CURRENT_QUARTER}
                </span>
                <span className="rounded-full border border-[#f2d98c] bg-[#fff8e1] px-2 py-0.5 font-medium text-[#7a5300]">Synthetic data</span>
              </div>
            </header>
            <TourBar />
            <Suspense fallback={null}>
              <ScrollToHash />
            </Suspense>
            <main id="main" className="mx-auto max-w-[1240px] px-4 pb-16 pt-6 sm:px-8">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
