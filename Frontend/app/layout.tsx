import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import AppProviders from "@/components/AppProviders";
import AppShell from "./AppShell";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-serif", weight: ["400", "500", "600", "700"] });
const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: BRAND, template: `%s · ${BRAND}` },
  description: "Commercial lease abstraction with cited, auditable terms across every amendment.",
};
export const viewport: Viewport = { themeColor: "#F4F5F7" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>
        <AppProviders>
          <AppShell>{children}</AppShell>
        </AppProviders>
      </body>
    </html>
  );
}