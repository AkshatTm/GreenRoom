import path from "node:path";
import type { NextConfig } from "next";

const repositoryRoot = path.resolve(__dirname, "..");

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  turbopack: { root: repositoryRoot },
  outputFileTracingRoot: repositoryRoot,
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
