import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { getClient } from "@/lib/clients";

/** The signed-in owner or staff member and their business (POR-01, NFR-03). */
export async function appContext() {
  const user = await requireUser(["owner", "staff"]);
  const client = user.clientId ? await getClient(await getDb(), user, user.clientId) : null;
  return { user, client };
}

export function greeting(d = new Date()) {
  // Barbados is UTC-4 all year.
  const h = (d.getUTCHours() + 20) % 24;
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
