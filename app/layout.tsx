import type { Metadata } from "next";
// Same typefaces as quiethouserecording.com, served from our own build (no font CDN).
import "@fontsource/oswald/400.css";
import "@fontsource/oswald/500.css";
import "@fontsource/arimo/400.css";
import "@fontsource/arimo/500.css";
import "@fontsource/arimo/600.css";
import "@fontsource/arimo/700.css";
import "./globals.css";

export const metadata: Metadata = { title: "Studio CRM", description: "Run your recording studio" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
