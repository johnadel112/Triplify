import type { NextConfig } from "next";
import { backendUrl } from "./lib/backend-url";

const nextConfig: NextConfig = {
  images: {
    // The home film's stills (components/ui/cabin-to-sky-film-hero.tsx).
    remotePatterns: [new URL("https://systra.tools/templates/private-charter/**")],
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl()}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
