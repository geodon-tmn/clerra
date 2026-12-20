import Link from "next/link";
import { getDb } from "@/db";
import { Val } from "@/components/app/EntriesTable";
import { toRow } from "@/components/app/entries";
import { amount, billDate, needsAttention, shortDay, vatCodeLabel, type EntryRow } from "@/components/app/format";
import { MonthPicker } from "@/components/app/MonthPicker";
import { appContext } from "@/lib/app";
import { listEntries } from "@/lib/documents";
import { monthOptions, pickMonth } from "@/lib/months";

const matches = (r: EntryRow, q: string) =>
  [r.supplier, r.billNo, r.category, r.fileName, r.total?.toFixed(2), ...r.lines.map((l) => l.description)].some((v) => v && v.toLowerCase().includes(q));

/**
 * Purchase statement for a month (POR-04): every bill, or every line item, with account, VAT and
 * totals, laid out like the bookkeeper's import sheet. What needs attention is in red. Bills
 * still being read are listed too.
 */
export default async function Statement({ searchParams }: { searchParams: Promise<{ month?: string; view?: string; q?: string }> }) {
  const { user, client } = await appContext();
  const sp = await searchParams;
  const month = pickMonth(sp.month, true);
  const view = sp.view === "bills" ? "bills" : "lines";
  const q = sp.q?.trim().toLowerCase() ?? "";
  const all = client ? (await listEntries(await getDb(), user, client.id)).map(toRow) : [];
  const bills = all.filter((r) => (month === "all" || r.month === month) && (!q || matches(r, q)));
  const lineCount = bills.reduce((n, r) => n + Math.max(1, r.lines.length), 0);
  const bbd = bills.filter((r) => r.currency === "BBD");
  const sum = (k: "subtotal" | "vat" | "total") => bbd.reduce((t, r) => t + (r[k] ?? 0), 0);
  const attention = bills.filter(needsAttention).length;
  const link = (v: string) => `/app/statement?month=${month}&view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const f = (r: EntryRow, k: string) => r.flagFields.includes(k);
  const BillNo = ({ r }: { r: EntryRow }) => (
    <Link href={`/app/documents/${r.id}`} className={`bill-link${f(r, "billNo") ? " attn" : ""}`}>{r.billNo ?? (r.status.label === "Processing" ? "…" : "No number")}</Link>
  );
  const Date_ = ({ r }: { r: EntryRow }) => (r.status.label === "Processing" ? <span className="muted">Processing</span> : <Val v={shortDay(billDate(r))} flag={f(r, "date") || (!r.date && !r.noDate)} />);
  const due = (r: EntryRow) => (r.paymentStatus === "paid" ? <span className="muted">Paid</span> : <Date_ r={r} />);

  return (
    <>
      <header className="page-head">
        <div className="title-row">
          <h1 className="page-title">Purchase statement</h1>
          <MonthPicker months={monthOptions(all.map((r) => r.month))} value={month} allowAll />
        </div>
        <Link href="/app/exports" className="btn btn-primary">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 15V4M7 9l5-5 5 5M4 20h16" /></svg>
          Export
        </Link>
      </header>
      <div className="row-between">
        <div className="seg" role="tablist" aria-label="Show">
          <Link href={link("bills")} role="tab" aria-selected={view === "bills"} className={view === "bills" ? "on" : undefined}>Bills</Link>
          <Link href={link("lines")} role="tab" aria-selected={view === "lines"} className={view === "lines" ? "on" : undefined}>Line items</Link>
        </div>
        <span className="muted">Currency: <strong>{client?.currency ?? "BBD"}</strong></span>
      </div>
      {attention > 0 && (
        <div className="notice notice-error" role="status">
          {attention} {attention === 1 ? "bill needs" : "bills need"} your attention. What needs a look is in red. <Link href="/app/attention">Review</Link>
        </div>
      )}

      <section className="card card-flush" aria-label="Purchase statement">
        <form className="table-tools" role="search">
          <input type="hidden" name="month" value={month} />
          <input type="hidden" name="view" value={view} />
          <label className="search-box">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <span className="sr-only">Search</span>
            <input name="q" type="search" placeholder="Search supplier, bill or item" defaultValue={sp.q ?? ""} />
          </label>
          {q && <Link href={`/app/statement?month=${month}&view=${view}`} className="btn btn-quiet">Clear</Link>}
        </form>

        {bills.length === 0 ? (
          <p className="empty" style={{ margin: 0 }}>{q ? "Nothing matches." : month === "all" ? "No bills yet." : "No bills for this month yet."}</p>
        ) : (
          <div className="table-scroll">
            {view === "lines" ? (
              <table className="statement">
                <thead>
                  <tr>
                    <th scope="col">Bill no.</th><th scope="col">Supplier</th><th scope="col">Bill date</th><th scope="col">Due date</th>
                    <th scope="col">Description</th><th scope="col">Account</th><th scope="col" className="r">Amount</th><th scope="col">VAT code</th><th scope="col" className="r">VAT</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.flatMap((r) => {
                    const flaggedLines = f(r, "lines");
                    const lines = r.lines.length ? r.lines : [null];
                    return lines.map((l, i) => (
                      <tr key={`${r.id}-${i}`} className={`${r.status.tone === "error" ? "row-attn" : ""}${i === 0 ? " bill-start" : ""}`}>
                        <td><BillNo r={r} /></td>
                        <td className={f(r, "supplier") ? "attn" : undefined}>{r.supplier ?? <span className="attn missing">Missing</span>}</td>
                        <td className="nowrap"><Date_ r={r} /></td>
                        <td className="nowrap">{due(r)}</td>
                        <td>{l ? l.description || <span className="attn missing">No description</span> : r.status.label === "Processing" ? <span className="muted">Being read</span> : <span className="attn missing">No items read</span>}</td>
                        <td className="small">{r.category ?? <span className="muted">–</span>}</td>
                        <td className="r num">{l ? <Val v={l.amount === null ? null : amount(l.amount)} flag={flaggedLines && (l.amount === null || l.confidence < 0.85)} /> : <Val v={r.total === null ? null : amount(r.total)} flag={f(r, "total")} />}</td>
                        <td>{l ? vatCodeLabel(l.taxCode) : ""}</td>
                        <td className="r num">{l ? (l.taxAmount === null ? (l.taxCode === "NO_VAT" ? "0.00" : "") : amount(l.taxAmount)) : <Val v={r.vat === null ? null : amount(r.vat)} flag={f(r, "vat")} />}</td>
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            ) : (
              <table className="statement">
                <thead>
                  <tr>
                    <th scope="col">Bill no.</th><th scope="col">Supplier</th><th scope="col">Bill date</th><th scope="col">Due date</th>
                    <th scope="col">Account</th><th scope="col" className="r">Subtotal</th><th scope="col" className="r">VAT</th><th scope="col" className="r">Total</th><th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((r) => (
                    <tr key={r.id} className={r.status.tone === "error" ? "row-attn" : undefined}>
                      <td><BillNo r={r} /></td>
                      <td className={f(r, "supplier") ? "attn" : undefined}>{r.supplier ?? <span className="attn missing">Missing</span>}</td>
                      <td className="nowrap"><Date_ r={r} /></td>
                      <td className="nowrap">{due(r)}</td>
                      <td className="small">{r.category ?? <span className="muted">–</span>}</td>
                      <td className="r num"><Val v={r.subtotal === null ? null : amount(r.subtotal)} flag={f(r, "subtotal")} /></td>
                      <td className="r num"><Val v={r.vat === null ? null : amount(r.vat)} flag={f(r, "vat")} /></td>
                      <td className="r num strong"><Val v={r.total === null ? null : amount(r.total)} flag={f(r, "total") || (r.total === null && r.status.label !== "Processing")} /></td>
                      <td><span className={`pill pill-${r.status.tone}`}>{r.status.label}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {bills.length > 0 && (
          <div className="statement-foot">
            <span>{bills.length} {bills.length === 1 ? "bill" : "bills"} · {lineCount} line {lineCount === 1 ? "item" : "items"}</span>
            <span className="foot-sums">
              <span>Subtotal <span className="num">{amount(sum("subtotal"))}</span></span>
              <span>VAT <span className="num">{amount(sum("vat"))}</span></span>
              <span className="foot-total">Total {client?.currency ?? "BBD"} <span className="num">{amount(sum("total"))}</span></span>
            </span>
          </div>
        )}
      </section>
    </>
  );
}
