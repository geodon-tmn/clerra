import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { endSession, SESSION_COOKIE } from "@/lib/auth/core";
import { baseUrl } from "@/lib/url";

export async function POST(req: NextRequest) {
  await endSession(await getDb(), req.cookies.get(SESSION_COOKIE)?.value);
  const res = NextResponse.redirect(`${await baseUrl()}/signin`, { status: 303 });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
