import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { homeFor, redeemLoginToken } from "@/lib/auth/core";
import { redirectHere, setSessionCookie } from "@/lib/auth/cookie";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const result = token ? await redeemLoginToken(await getDb(), token) : null;
  if (!result) return redirectHere(NextResponse, "/signin?error=expired");
  const res = redirectHere(NextResponse, homeFor(result.user.role));
  setSessionCookie(res, req, result.sessionToken);
  return res;
}
