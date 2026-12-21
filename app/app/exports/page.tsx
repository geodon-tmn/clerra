import Link from "next/link";
import { getDb } from "@/db";
import { ExportForm } from "@/components/app/ExportForm";
import { PeriodPicker } from "@/components/app/PeriodPicker";
import { amount } from "@/components/app/format";
import { appContext, clientEntries } from "@/lib/app";
import { FORMATS, listExports, planExport, type ExportFormat } from "@/lib/exports";
import { periodLabel, pickPeriod, yearOptions } from "@/lib/months";

const BOOKS: Record<string, string> = { qbo: "QuickBooks Online", qbd: "QuickBooks Desktop", zoho: "Zoho Books", csv: "a CSV file", xlsx: "Excel" };

/** Export files for the business's books (EXP-01 to EXP-04). */
export default async function Exports({ searchParams }: { searchParams: Promise<{ month?: string; year?: string; empty?: string }> }) {
  const { user, client } = await appContext();
  const sp = await searchParams;
  const period = pickPeriod(sp);
  const db = await getDb();
  const entries = await clientEntries();
  const years = yearOptions(entries.map((e) => (e.docDate ?? e.createdAt.toISOString()).slice(0, 7)));
  const plan = client ? await planExport(db, user, client.id, { period, onlyNew: true }) : null;
  const history = client ? await listExports(db, client.id) : [];
  const books = client?.booksType ?? "qbo";
  const defaultFormat: ExportFormat = books === "qbo" ? "qbo" : "ledger";
  const label = periodLabel(period);
  const c = plan?.counts;

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Exports</h1>
          <p className="page-sub">Files to bring your bills into {BOOKS[books]}. Only documents that are ready are included; fix anything that needs attention first.</p>
        </div>
        <PeriodPicker years={years} year={period.year} month={period.month} />
      </header>
      {sp.empty && <div className="notice notice-warn" role="status">There was nothing to export for that period. Documents that need attention aren&rsquo;t included.</div>}

      <div className="home-grid">
        <section className="card stack" aria-labelledby="make-h">
          <h2 id="make-h" className="card-title" style={{ margin: 0 }}>Export {label}</h2>
          <ul className="export-counts">
            <li><strong>{c?.ready ?? 0}</strong> ready to export</li>
            {!!c?.exported && <li><strong>{c.exported}</strong> exported before</li>}
            {!!c?.attention && <li className="attn"><strong>{c.attention}</strong> {c.attention === 1 ? "needs" : "need"} attention, not included. <Link href="/app/attention">Fix {c.attention === 1 ? "it" : "them"}</Link></li>}
            {!!c?.processing && <li className="muted"><strong>{c.processing}</strong> still processing</li>}
          </ul>
          {!!plan?.missingAccounts.length && (
            <div className="notice notice-warn" role="status">
              {plan.missingAccounts.length === 1 ? "This account isn't" : "These accounts aren't"} in your chart of accounts yet: <strong>{plan.missingAccounts.join(", ")}</strong>. Add {plan.missingAccounts.length === 1 ? "it" : "them"} in {BOOKS[books]} before importing, or change the account on those bills.
            </div>
          )}
          {!!plan?.differentCurrency && <p className="muted small" style={{ margin: 0 }}>{plan.differentCurrency} {plan.differentCurrency === 1 ? "bill is" : "bills are"} in another currency; the Currency column shows it.</p>}
          <ExportForm>
            <input type="hidden" name="year" value={String(period.year)} />
            {period.year !== "all" && <input type="hidden" name="month" value={String(period.month)} />}
            <label>
              Format
              <select name="format" defaultValue={defaultFormat}>
                {(Object.keys(FORMATS) as ExportFormat[]).map((f) => <option key={f} value={f}>{FORMATS[f].name}</option>)}
              </select>
            </label>
            <label className="inline">
              <input type="checkbox" name="onlyNew" defaultChecked />
              Only documents not exported yet
            </label>
            <button type="submit" className="btn btn-primary" disabled={!c || (c.ready === 0 && c.exported === 0)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M4 20h16" /></svg>
              Download CSV
            </button>
          </ExportForm>
          {(books === "qbd" || books === "zoho" || books === "xlsx") && (
            <p className="muted small" style={{ margin: 0 }}>Files made for {BOOKS[books]} are coming next. Meanwhile the CSV ledger has every detail your bookkeeper needs.</p>
          )}
        </section>

        <section className="card stack" aria-labelledby="how-h">
          <h2 id="how-h" className="card-title" style={{ margin: 0 }}>Importing into QuickBooks Online</h2>
          <ol className="steps">
            <li>In QuickBooks Online, go to <strong>Settings ⚙ → Import data → Bills</strong>, and upload the file.</li>
            <li>Choose the date format <strong>DD/MM/YYYY</strong> and amounts <strong>Exclusive of tax</strong>.</li>
            <li>The columns are named to match, so the mapping fills itself in. Tick <strong>Add new suppliers that don&rsquo;t already exist</strong>.</li>
            <li>Match the VAT codes to yours, check the summary, and start the import.</li>
          </ol>
          <p className="muted small" style={{ margin: 0 }}>
            To keep the bill numbers, turn on custom transaction numbers first (Settings ⚙ → Account and settings → Sales). QuickBooks suggests at most 100 bills per import. Accounts must already be in QuickBooks.
          </p>
        </section>
      </div>

      <section className="card card-flush" aria-labelledby="hist-h">
        <h2 id="hist-h" className="card-title card-pad" style={{ margin: 0 }}>Earlier exports</h2>
        {history.length === 0 ? (
          <p className="empty" style={{ margin: 0 }}>No exports yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="statement">
              <thead><tr><th scope="col">Made</th><th scope="col">Period</th><th scope="col">Format</th><th scope="col" className="r">Bills</th><th scope="col" className="r">Total (BBD)</th><th scope="col">File</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="nowrap">{h.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" })}</td>
                    <td>{h.period}</td>
                    <td>{FORMATS[h.format as ExportFormat]?.name ?? h.format}</td>
                    <td className="r num">{h.billCount}</td>
                    <td className="r num">{h.total === null ? "" : amount(Number(h.total))}</td>
                    <td><a href={`/app/exports/download?id=${h.id}`} download>Download again</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
