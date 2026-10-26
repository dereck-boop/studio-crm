import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
// Same typefaces as quiethouserecording.com, served from our own build (no font CDN).
import "@fontsource/oswald/400.css";
import "@fontsource/oswald/500.css";
import "@fontsource/arimo/400.css";
import "@fontsource/arimo/500.css";
import "@fontsource/arimo/600.css";
import "@fontsource/arimo/700.css";
import "./globals.css";
import { ErrorFlash } from "@/components/ErrorFlash";

export const metadata: Metadata = { title: { default: "Studio CRM", template: "%s · Studio CRM" }, description: "Run your recording studio" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Suspense fallback={null}><ErrorFlash /></Suspense>
        {children}
      </body>
    </html>
  );
}
