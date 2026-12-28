import { NextResponse } from "next/server";
import { timingSafeEqualStr } from "./webhook";

/**
 * Optional admin-token gate for mutating/dashboard APIs.
 *
 * If ADMIN_API_TOKEN is unset the app is in open/demo mode and every request
 * passes (a warning is logged once per request in production). If it IS set,
 * callers must send `x-admin-token: <token>` (the dashboard does this from a
 * localStorage value) or `Authorization: Bearer <token>`.
 *
 * This is deliberately minimal — a real deployment should put proper user
 * auth (NextAuth/Clerk/etc.) in front of /dashboard. See README.
 */
export function isAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_API_TOKEN);
}

/** Returns null when the request is authorised, or a 401 Response to return. */
export function checkAdmin(request: Request): NextResponse | null {
  const expected = process.env.ADMIN_API_TOKEN;
  if (!expected) return null;
  const headerToken =
    request.headers.get("x-admin-token") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (headerToken && timingSafeEqualStr(headerToken, expected)) return null;
  return NextResponse.json(
    { error: "Unauthorized: provide a valid x-admin-token header (see dashboard Admin token field)." },
    { status: 401 }
  );
}
