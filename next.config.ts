import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 — нативный модуль, не должен бандлиться в server bundle.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
