import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { endSession, SESSION_COOKIE } from "@/lib/auth/core";
import { clearSessionCookie, redirectHere } from "@/lib/auth/cookie";

export const dynamic = "force-dynamic";

/** Sign out: end the session, clear the cookie, and go to the sign-in page on the same address. */
export async function POST(req: NextRequest) {
  try {
    await endSession(await getDb(), req.cookies.get(SESSION_COOKIE)?.value);
  } catch (e) {
    console.error("[signout] couldn't end the session:", (e as Error).message);
  }
  const res = redirectHere(NextResponse, "/signin?signedout=1");
  clearSessionCookie(res, req);
  return res;
}
