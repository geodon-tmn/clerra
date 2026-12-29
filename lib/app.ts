import { acceptedCurrentTerms } from "./auth/core";
import { cookies } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { ACTING_COOKIE } from "@/lib/acting";
import { requireUser } from "@/lib/auth";
import { isStaffRole } from "@/lib/auth/core";
import { getClient } from "@/lib/clients";
import { listEntries } from "@/lib/documents";

/**
 * The signed-in person and the business whose app they're in (POR-01, NFR-03). For the business's
 * owner and staff that's their own business. Clerra staff get here only through Outsourced review,
 * for a business that has turned it on; `acting` is then true.
 */
export const appContext = cache(async function appContext() {
  const user = await requireUser(["owner", "staff", "admin", "reviewer"]);
  const db = await getDb();
  if (isStaffRole(user.role)) {
    const id = (await cookies()).get(ACTING_COOKIE)?.value;
    const client = id ? await getClient(db, user, id).catch(() => null) : null;
    if (!client || !client.managedReview) redirect("/admin");
    return { user, client, acting: true as const };
  }
  // Customers review and accept the current Terms and Privacy statement before using Clerra (WEB-05).
  if (!acceptedCurrentTerms(user)) redirect("/signin/accept-terms");
  const client = user.clientId ? await getClient(db, user, user.clientId) : null;
  return { user, client, acting: false as const };
});

/** The business's entries, loaded once per page view however many parts of the page need them. */
export const clientEntries = cache(async () => {
  const { user, client } = await appContext();
  return client ? listEntries(await getDb(), user, client.id) : [];
});

export function greeting(d = new Date()) {
  // Barbados is UTC-4 all year.
  const h = (d.getUTCHours() + 20) % 24;
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
