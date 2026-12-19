import { NextResponse, type NextRequest } from "next/server";

/**
 * Form actions (Next.js Server Actions) behind Replit's proxy.
 *
 * Next refuses a form action when the browser's address (Origin) doesn't match the host the
 * server sees, to stop other websites submitting forms. Behind Replit's proxy those two can differ
 * even for our own pages, which made actions fail with "Invalid Server Actions request".
 *
 * Browsers label every request with Sec-Fetch-Site, and other websites can't set it. When it says
 * the request came from this same site, the host Next compares against is set to the browser's
 * address, so the check passes. Requests from other sites keep their headers, and Next still
 * refuses them.
 */
export function middleware(req: NextRequest) {
  if (req.method !== "POST" || !req.headers.has("next-action")) return NextResponse.next();
  const origin = req.headers.get("origin");
  if (req.headers.get("sec-fetch-site") !== "same-origin" || !origin) return NextResponse.next();
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return NextResponse.next();
  }
  const headers = new Headers(req.headers);
  headers.set("x-forwarded-host", originHost);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/).*)"],
};
