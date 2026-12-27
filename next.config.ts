import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Addresses from before the site was cut down to the tool and the guide. `?example=` is kept.
  async redirects() {
    return [
      { source: "/detector", destination: "/", permanent: true },
      { source: "/report", destination: "/", permanent: true },
      { source: "/team", destination: "/guide", permanent: true },
      { source: "/anti-patterns", destination: "/guide", permanent: true },
      { source: "/anti-patterns/:id", destination: "/guide#:id", permanent: true },
    ];
  },
};

export default nextConfig;
