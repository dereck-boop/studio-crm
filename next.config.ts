import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  // Receipt photos and PDFs are uploaded through server actions (Vercel caps requests at 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Links out of private pages (band, client, invoice) send only the site name, never the secret link.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "geolocation=(), microphone=(), payment=()" },
        ],
      },
      {
        // Other sites can't show the CRM inside a frame (clickjacking). The booking page, the mastering request
        // page and web forms are the exception: they're embedded on quiethouserecording.com.
        source: "/((?!book/|master/|f/|embed\\.js).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
  // rec.quiet.house is a short link to the studio's link-in-bio page.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "rec.quiet.house" }],
        destination: "https://crm.quiet.house/bio/quiethouse-recording",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
