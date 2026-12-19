import Link from "next/link";
import { getDb } from "@/db";
import { EntriesTable } from "@/components/app/EntriesTable";
import { toRow } from "@/components/app/entries";
import { appContext } from "@/lib/app";
import { entryMonths, listEntries } from "@/lib/documents";

const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** The business's receipts as a table of entries, with the receipt attached to each row (POR-04, POR-07). */
export default async function Receipts({ searchParams }: { searchParams: Promise<{ month?: string; q?: string; deleted?: string }> }) {
  const { user, client } = await appContext();
  const { month: m, q, deleted } = await searchParams;
  const month = m && /^\d{4}-\d{2}$/.test(m) ? m : undefined;
  const db = await getDb();
  const all = client ? await listEntries(db, user, client.id) : [];
  const rows = (client && (month || q) ? await listEntries(db, user, client.id, { month, q }) : all).map(toRow);
  const months = entryMonths(all);
  const attention = rows.filter((r) => r.status.label === "Needs a look").length;

  return (
    <>
      <header className="app-head row-between">
        <h1 className="display">Receipts</h1>
        <Link href="/app" className="btn btn-primary btn-sm">Send receipts</Link>
      </header>
      {all.length > 0 && (
        <form className="filters" role="search">
          <label>
            <span className="sr-only">Month</span>
            <select name="month" defaultValue={month ?? ""}>
              <option value="">All months</option>
              {months.map((mo) => <option key={mo} value={mo}>{monthName(mo)}</option>)}
            </select>
          </label>
          <label className="grow">
            <span className="sr-only">Search</span>
            <input name="q" type="search" placeholder="Search supplier, bill number or amount" defaultValue={q ?? ""} />
          </label>
          <button type="submit" className="btn">Show</button>
          {(month || q) && <Link href="/app/receipts" className="btn btn-quiet">Clear</Link>}
        </form>
      )}
      {deleted && <div className="notice notice-ok" role="status">Receipt deleted.</div>}
      {rows.length > 0 && <p className="muted small" style={{ margin: 0 }}>Tick receipts to delete several at once.</p>}
      {attention > 0 && (
        <div className="notice notice-warn" role="status">
          {attention} {attention === 1 ? "receipt needs" : "receipts need"} a look. <Link href="/app/review">Review {attention === 1 ? "it" : "them"}</Link>
        </div>
      )}
      {all.length === 0 ? (
        <div className="card empty">Nothing yet. Send receipts from Home and they appear here as entries, with the receipt attached.</div>
      ) : rows.length === 0 ? (
        <div className="card empty">No receipts match. <Link href="/app/receipts">Show all</Link></div>
      ) : (
        <section className="card card-flush" aria-label="Receipts"><EntriesTable rows={rows} selectable /></section>
      )}
    </>
  );
}
