import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Studio CRM", description: "Run your recording studio" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
