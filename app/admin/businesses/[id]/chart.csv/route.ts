import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { userWithRole } from "@/lib/auth";
import { getClient, listImported } from "@/lib/clients";
import { chartCsv } from "@/lib/starter-chart";

/** The business's chart of accounts as CSV, for the bookkeeper to import into their books (SUP-04). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await userWithRole(["admin", "reviewer"]);
  if (!user) return new NextResponse("Not allowed", { status: 401 });
  const { id } = await params;
  const db = await getDb();
  const client = await getClient(db, user, id).catch(() => null);
  if (!client) return new NextResponse("Not found", { status: 404 });
  const { accounts } = await listImported(db, user, id);
  const name = client.name.replace(/[^\w -]/g, "").trim().replace(/\s+/g, " ") || "business";
  return new NextResponse(chartCsv(accounts), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name} chart of accounts.csv"`,
    },
  });
}
