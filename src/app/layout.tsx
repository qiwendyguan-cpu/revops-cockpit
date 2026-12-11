import type { Metadata } from "next";
import { Archivo, Geist_Mono, Inter } from "next/font/google";
import { Suspense } from "react";
import { ScrollToHash } from "@/components/ScrollToHash";
import { TourBar } from "@/components/TourBar";
import { Nav } from "@/components/Nav";
import { OnThisPage } from "@/components/OnThisPage";
import { CURRENT_QUARTER, weekOfQuarter } from "@/lib/metrics";
import { shortDate } from "@/lib/format";
import { SNAPSHOT } from "@/lib/metrics";
import "./globals.css";

/** Body: Inter. Headings: Archivo at its widest setting, a free stand-in for a wide light display face. */
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "RevOps Cockpit", template: "%s · RevOps Cockpit" },
  description: "Pipeline, forecast, capacity and quota planning for a fictional SaaS company (synthetic data).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${archivo.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Skip to content
        </a>
        {/* Announcement strip */}
        <div className="bg-ink px-4 py-2.5 text-center text-[13px] font-medium text-white">
          As of {shortDate(SNAPSHOT)} · week {weekOfQuarter()} of {CURRENT_QUARTER} · Synthetic data for a fictional company (Fieldline)
        </div>
        <div className="pt-3">
          <Nav />
        </div>
        <TourBar />
        <Suspense fallback={null}>
          <ScrollToHash />
        </Suspense>
        <div className="mx-auto max-w-[1440px] px-4 pb-16 pt-8 sm:px-8 sm:pt-12 lg:px-16 xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-14">
          <main id="main" className="min-w-0">
            {children}
          </main>
          <aside className="hidden xl:block">
            <OnThisPage />
          </aside>
        </div>
      </body>
    </html>
  );
}
