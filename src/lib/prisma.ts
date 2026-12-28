import path from "node:path";
import { PrismaClient } from "@prisma/client";
import * as adapterLibsql from "@prisma/adapter-libsql";

// Namespace import (rather than a named one) so CJS loaders like tsx, which
// elide unused-looking named imports, keep the runtime class binding.
const PrismaLibSQL = adapterLibsql.PrismaLibSQL;

// ─────────────────────────────────────────────────────────────────────────────
// Prisma client with the LibSQL driver adapter (see `engineType = "client"`
// in prisma/schema.prisma).
//
// DATABASE_URL handling: Prisma's CLI interprets a relative SQLite path
// (`file:./dev.db`) relative to the schema directory (prisma/), while the
// LibSQL adapter interprets it relative to the process CWD. To keep ONE
// canonical location for both, relative file: URLs are resolved against
// <cwd>/prisma here — so `DATABASE_URL="file:./dev.db"` always means
// `<app>/prisma/dev.db`, whether written by `prisma migrate` or by this app.
// Absolute file: URLs and remote `libsql://` / `https://` URLs (Turso) are
// passed through untouched; set DATABASE_AUTH_TOKEN for remote databases.
// ─────────────────────────────────────────────────────────────────────────────

function resolveLibsqlUrl(): { url: string; authToken?: string } {
  const raw = process.env.DATABASE_URL ?? "file:./dev.db";
  const authToken = process.env.DATABASE_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || undefined;
  if (raw.startsWith("libsql://") || raw.startsWith("https://") || raw.startsWith("http://")) {
    return { url: raw, authToken };
  }
  if (raw.startsWith("file:")) {
    const rel = raw.slice("file:".length).replace(/^\/+/, "");
    const abs = path.isAbsolute(rel) ? rel : path.resolve(process.cwd(), "prisma", rel);
    return { url: `file:${abs}`, authToken };
  }
  return { url: raw, authToken };
}

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaLibSQL(resolveLibsqlUrl());
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

// Standard Next.js singleton: reuse one client across dev hot-reloads.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
