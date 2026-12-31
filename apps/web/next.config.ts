import "@kumo-toban/env/web";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typedRoutes: true,
  reactCompiler: true,
  transpilePackages: ["shiki", "@kumo-toban/env"],
  // docker/Dockerfile: one folder with all the server needs, built in little memory. Types are checked before a release, not while someone builds their copy.
  ...(process.env.DOCKER_BUILD && {
    output: "standalone",
    typescript: { ignoreBuildErrors: true },
    experimental: { webpackMemoryOptimizations: true, cpus: 2 },
  }),
  // Another site must not hide /auth/connect under its own page and have someone click "Allow" there.
  headers: async () => [{ source: "/auth/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] }],
};

export default nextConfig;
