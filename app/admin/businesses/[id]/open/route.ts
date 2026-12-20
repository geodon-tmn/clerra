import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { ACTING_COOKIE, ACTING_HOURS } from "@/lib/acting";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { isStaffRole } from "@/lib/auth/core";
import { isHttps, redirectHere } from "@/lib/auth/cookie";
import { getClient } from "@/lib/clients";

export const dynamic = "force-dynamic";

/** Open a business's own pages to fix what needs attention, for Outsourced review (REV). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user || !isStaffRole(user.role)) return redirectHere(NextResponse, "/signin");
  const { id } = await params;
  const db = await getDb();
  const client = await getClient(db, user, id).catch(() => null);
  if (!client?.managedReview) return redirectHere(NextResponse, `/admin/businesses/${id}?error=${encodeURIComponent("Turn on Outsourced review for this business first.")}`);
  await audit(db, { userId: user.id, clientId: id, objectType: "client", objectId: id, action: "open_for_review" });
  const res = redirectHere(NextResponse, "/app/attention");
  res.cookies.set(ACTING_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: isHttps(req), path: "/", maxAge: ACTING_HOURS * 3600 });
  return res;
}
