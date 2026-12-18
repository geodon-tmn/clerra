import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { homeFor, redeemLoginToken, SESSION_COOKIE, SESSION_TTL_DAYS } from "@/lib/auth/core";
import { baseUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const base = await baseUrl();
  const token = req.nextUrl.searchParams.get("token");
  const result = token ? await redeemLoginToken(await getDb(), token) : null;
  if (!result) return NextResponse.redirect(`${base}/signin?error=expired`);
  const res = NextResponse.redirect(`${base}${homeFor(result.user.role)}`);
  res.cookies.set(SESSION_COOKIE, result.sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: base.startsWith("https"),
    path: "/",
    maxAge: SESSION_TTL_DAYS * 86_400,
  });
  return res;
}
