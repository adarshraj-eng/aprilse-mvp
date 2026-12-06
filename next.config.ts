import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A stray package-lock.json in the home folder confuses Next about the project root.
  turbopack: { root: path.resolve(__dirname) },
};

export default nextConfig;
