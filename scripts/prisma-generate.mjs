#!/usr/bin/env node
/**
 * `prisma generate` wrapper used by the postinstall hook.
 *
 * With `engineType = "client"` the generated client is pure JS/WASM and needs
 * no native query engine at runtime — but the Prisma CLI still tries to
 * download its (unused-for-generate) native schema/query engines on startup,
 * which fails on machines/networks that can't reach binaries.prisma.sh.
 * Pointing the CLI's engine env vars at the Node binary itself (a file that
 * certainly exists, and is never executed during client-engine generation)
 * makes generation reliable everywhere. Real migration commands
 * (`prisma migrate dev`, `prisma db push`) don't go through this wrapper and
 * behave normally on a machine with internet access.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const env = { ...process.env };
env.PRISMA_SCHEMA_ENGINE_BINARY ||= process.execPath;
env.PRISMA_QUERY_ENGINE_LIBRARY ||= process.execPath;

let cli;
try {
  cli = require.resolve("prisma/build/index.js");
} catch {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  cli = path.join(root, "node_modules/prisma/build/index.js");
}

const result = spawnSync(process.execPath, [cli, "generate", ...process.argv.slice(2)], {
  env,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
