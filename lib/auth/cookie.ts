import type { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_TTL_DAYS } from "./core";

/** True when the person reached the app over HTTPS (behind Replit's proxy the header says so). */
export const isHttps = (req: NextRequest) =>
  (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")).split(",")[0].trim() === "https";

/**
 * A redirect to a page on the same address the person is using. A relative Location keeps them
 * on that address, whatever APP_URL or the proxy say, so their sign-in cookie always applies.
 */
export function redirectHere(res: typeof NextResponse, path: string) {
  return new res(null, { status: 303, headers: { location: path, "cache-control": "no-store" } });
}

const base = (req: NextRequest) => ({ httpOnly: true, sameSite: "lax" as const, secure: isHttps(req), path: "/" });

export function setSessionCookie(res: NextResponse, req: NextRequest, token: string) {
  res.cookies.set(SESSION_COOKIE, token, { ...base(req), maxAge: SESSION_TTL_DAYS * 86_400 });
}

/** Remove the sign-in cookie, with the same settings it was set with so every browser drops it. */
export function clearSessionCookie(res: NextResponse, req: NextRequest) {
  res.cookies.set(SESSION_COOKIE, "", { ...base(req), maxAge: 0, expires: new Date(0) });
}
