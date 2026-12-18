import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Imports send a spreadsheet or a (shrunk) photo to a server action. Vercel caps request bodies at ~4.5 MB anyway.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // The demo roofer was JC Roofing until 18 Dec 2026, now Cairn Campbell: old quote-page links still work
  async redirects() {
    return [{ source: "/quote/jc", destination: "/quote/cairn", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=()" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'") + "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org https://tilecache.rainviewer.com https://s3.amazonaws.com https://gibs.earthdata.nasa.gov; connect-src 'self' https://tile.openstreetmap.org https://tilecache.rainviewer.com https://s3.amazonaws.com https://gibs.earthdata.nasa.gov; worker-src 'self' blob:; child-src blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
