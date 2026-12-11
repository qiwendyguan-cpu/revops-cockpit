import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { ScrollToHash } from "@/components/ScrollToHash";
import { TourBar } from "@/components/TourBar";
import { Nav } from "@/components/Nav";
import { CURRENT_QUARTER, weekOfQuarter } from "@/lib/metrics";
import { shortDate } from "@/lib/format";
import { SNAPSHOT } from "@/lib/metrics";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "RevOps Cockpit", template: "%s · RevOps Cockpit" },
  description: "Pipeline, forecast, capacity and quota planning for a fictional SaaS company (synthetic data).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Skip to content
        </a>
        <div className="flex min-h-screen flex-col lg:flex-row">
          <Nav />
          <div className="min-w-0 flex-1">
            <div className="border-b border-black/10 bg-white px-4 py-2 text-xs text-ink-2 sm:px-8">
              <span className="font-medium text-ink">As of {shortDate(SNAPSHOT)}</span> · week {weekOfQuarter()} of {CURRENT_QUARTER} ·
              source: data/revops_dataset.xlsx ·{" "}
              <span className="rounded bg-[#fff4d6] px-1.5 py-0.5 font-medium text-[#7a5300]">Synthetic data, fictional company</span>
            </div>
            <TourBar />
            <Suspense fallback={null}>
              <ScrollToHash />
            </Suspense>
            <main id="main" className="mx-auto max-w-[1200px] px-4 py-6 sm:px-8">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
