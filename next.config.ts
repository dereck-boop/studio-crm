import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  // Receipt photos and PDFs are uploaded through server actions (Vercel caps requests at 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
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
