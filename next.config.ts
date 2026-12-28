import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// Lets `next dev` access Cloudflare bindings locally via .dev.vars (no-op in build/prod).
initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The LibSQL driver adapter (and its optional native bindings) must be
  // loaded from node_modules at runtime on the server, not bundled by
  // webpack — otherwise optional-dependency requires fail the build.
  serverExternalPackages: [
    "@prisma/adapter-libsql",
    "@prisma/client",
    "@libsql/client",
    "libsql",
  ],
};

export default nextConfig;
