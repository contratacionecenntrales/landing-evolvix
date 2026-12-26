import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript sources.
  transpilePackages: ["@evolvix/gatekeeper", "@evolvix/connectors", "@evolvix/db", "@evolvix/agents", "@evolvix/jarvis", "@evolvix/marketplaces", "@evolvix/ops", "@evolvix/intelligence"],
  serverExternalPackages: ["@prisma/client", "bullmq", "ioredis"],
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  webpack: (cfg) => {
    // Packages use NodeNext-style ".js" specifiers that point at ".ts" files.
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return cfg;
  },
};

export default config;
