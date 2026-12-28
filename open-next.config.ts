import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";

const config = defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
});

// The package.json `build` script runs `next build && opennextjs-cloudflare build`
// so that *both* styles of Cloudflare Workers Builds settings work:
//   Build: `npm run build`            (+ Deploy: `npx wrangler deploy`)
//   Build: `npx opennextjs-cloudflare build` (+ Deploy: `npx opennextjs-cloudflare deploy`)
// By default OpenNext bundles by shelling out to `npm run build`, which would
// recurse into itself with the combined script. Pointing its internal build
// command straight at `next build` avoids the recursion while producing the
// exact same .next output for bundling.
(config as { buildCommand?: string }).buildCommand = "next build";

export default config;
