import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Where the build lands. Overridable so a production build can be made and
  // served while `next dev` is running in the same folder: `next build` clears
  // the dist directory, and dev's own artifacts live inside it, so a build at
  // the default path kills a running dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
