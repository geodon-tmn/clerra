import { NextResponse, type NextRequest } from "next/server";
import { ACTING_COOKIE } from "@/lib/acting";
import { isHttps, redirectHere } from "@/lib/auth/cookie";

export const dynamic = "force-dynamic";

/** Leave a business's pages and go back to its page in the admin portal. */
export async function POST(req: NextRequest) {
  const id = req.cookies.get(ACTING_COOKIE)?.value;
  const res = redirectHere(NextResponse, id && /^[\w-]+$/.test(id) ? `/admin/businesses/${id}` : "/admin");
  res.cookies.set(ACTING_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: isHttps(req), path: "/", maxAge: 0, expires: new Date(0) });
  return res;
}
