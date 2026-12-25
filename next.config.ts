import type { NextConfig } from "next";


const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["*.trycloudflare.com"],
  async headers() {
    return [{
      source: "/:path*",
      headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
    }];
  },
};

export default nextConfig;
