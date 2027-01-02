import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { appContext } from "@/lib/app";
import { buildExport, exportFileName, FORMATS, planExport, recordExport, taxNames, toExportBill, type ExportFormat } from "@/lib/exports";
import { redirectHere } from "@/lib/auth/cookie";
import { listEntries } from "@/lib/documents";
import { exportsLog } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { periodLabel, pickPeriod } from "@/lib/months";
import { listImported } from "@/lib/clients";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const file = (csv: string, name: string) =>
  new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });

/** Make an export file for a period and mark its documents as exported (EXP-01, EXP-04). */
export async function POST(req: NextRequest) {
  const { user, client } = await appContext();
  if (!client) return NextResponse.json({ error: "No business." }, { status: 403 });
  const f = await req.formData();
  const format = (String(f.get("format")) in FORMATS ? String(f.get("format")) : "qbo") as ExportFormat;
  const period = pickPeriod({ year: String(f.get("year") ?? ""), month: String(f.get("month") ?? "") });
  const db = await getDb();
  const plan = await planExport(db, user, client.id, { period, onlyNew: f.get("onlyNew") === "on" });
  if (!plan.bills.length) return redirectHere(NextResponse, "/app/exports?empty=1");
  const { csv, rows } = buildExport(format, plan.bills, plan.tax);
  const label = periodLabel(period);
  const name = exportFileName(format, client.name, label === "all time" ? "all" : label);
  await recordExport(db, user, client.id, { format, period: label, fileName: name, bills: plan.bills, rows });
  return file(csv, name);
}

/** Download an earlier export again, with the documents as they are now. */
export async function GET(req: NextRequest) {
  const { user, client } = await appContext();
  if (!client) return NextResponse.json({ error: "No business." }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const db = await getDb();
  const [rec] = await db.select().from(exportsLog).where(and(eq(exportsLog.id, id), eq(exportsLog.clientId, client.id)));
  if (!rec) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const ids = new Set(rec.documentIds);
  const [entries, lists] = await Promise.all([listEntries(db, user, client.id), listImported(db, user, client.id)]);
  const fields = client.customFields ?? [];
  const bills = entries.filter((e) => ids.has(e.id)).map((e) => toExportBill(e, fields));
  const tax = taxNames(lists.taxCodes.map((t) => ({ name: t.name, rate: t.rate === null ? null : Number(t.rate) })));
  const { csv } = buildExport(rec.format as ExportFormat, bills, tax);
  return file(csv, rec.fileName);
}
