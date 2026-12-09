import type { NextConfig } from "next";
import { backendUrl } from "./lib/backend-url";

const nextConfig: NextConfig = {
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
