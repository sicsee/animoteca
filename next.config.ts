import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow dev-server access from common LAN IPs (mobile testing over plain HTTP).
  // Hostname-only patterns (no protocol/port), per Next.js allowedDevOrigins.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  images: {
    qualities: [75, 85, 90],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
      },
      {
        // CDN de imagens da AniList (fonte principal aprovada para a próxima fase).
        protocol: "https",
        hostname: "s4.anilist.co",
      },
    ],
  },
};

export default nextConfig;
