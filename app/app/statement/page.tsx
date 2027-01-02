import Link from "next/link";
import { getDb } from "@/db";
import { Cell, ConfirmBill } from "@/components/app/Cell";
import { toRow } from "@/components/app/entries";
import { amount, billDate, needsAttention, shortDay, vatCodeLabel, type EntryRow } from "@/components/app/format";
import { PeriodPicker } from "@/components/app/PeriodPicker";
import { appContext, clientEntries } from "@/lib/app";
import { isSplit } from "@/lib/custom-fields";
import { taxNames, toExportBill, totalsByField } from "@/lib/exports";
import { listImported } from "@/lib/clients";
import { inPeriod, periodLabel, periodQuery, pickPeriod, yearOptions } from "@/lib/months";

const matches = (r: EntryRow, q: string) =>
  [r.supplier, r.billNo, r.category, r.fileName, r.total?.toFixed(2), ...Object.values(r.custom), ...r.lines.flatMap((l) => [l.description, l.plain, l.account])].some((v) => v && v.toLowerCase().includes(q));

/**
 * Purchase statement for a month, a year, or everything (POR-04): every bill, or every line item, with account, VAT and
 * totals, laid out like the bookkeeper's import sheet. What needs attention is in red. Bills
 * still being read are listed too.
 */
/** Bills sent to the browser at a time (NFR-01); the totals always cover the whole period. */
const PAGE = 100;

export default async function Statement({ searchParams }: { searchParams: Promise<{ month?: string; year?: string; view?: string; q?: string; show?: string }> }) {
  const { user, client } = await appContext();
  const sp = await searchParams;
  const period = pickPeriod(sp);
  const view = sp.view === "bills" ? "bills" : "lines";
  const q = sp.q?.trim().toLowerCase() ?? "";
  const raw = client ? await clientEntries() : [];
  const all = raw.map(toRow);
  const bills = all.filter((r) => inPeriod(r.month, period) && (!q || matches(r, q)));
  // Bills view: 100 bills a page. Line items view: whole bills up to about 200 items a page, as
  // every item has its own editable cells (NFR-01).
  const show = Math.max(PAGE, Math.min(5000, Number(sp.show) || PAGE));
  const shown = view === "bills" ? bills.slice(0, show) : (() => {
    const out: EntryRow[] = [];
    let items = 0;
    for (const r of bills) {
      if (out.length && items + Math.max(1, r.lines.length) > show * 2) break;
      out.push(r);
      items += Math.max(1, r.lines.length);
    }
    return out;
  })();
  const lineCount = bills.reduce((n, r) => n + Math.max(1, r.lines.length), 0);
  const bbd = bills.filter((r) => r.currency === "BBD");
  const sum = (k: "subtotal" | "vat" | "total") => bbd.reduce((t, r) => t + (r[k] ?? 0), 0);
  const attention = bills.filter(needsAttention).length;
  const link = (v: string, more = "") => `/app/statement?${periodQuery(period)}&view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}${more}`;
  const f = (r: EntryRow, k: string) => r.flagFields.includes(k);
  const lists = client ? await listImported(await getDb(), user, client.id) : null;
  const accounts = lists ? lists.accounts.map((a) => a.fullName) : [];
  const busy = (r: EntryRow) => r.status.label === "Processing";
  // The business's own fields, such as Unit (ADM-08): a column each, after the supplier.
  const fields = client?.customFields ?? [];
  // In the bills view the value is the whole receipt's; in the line items view each item has its
  // own, so one receipt can be split across units (ADM-09).
  const CustomCells = ({ r, line }: { r: EntryRow; line?: number }) => (
    <>
      {fields.map((cf) => {
        const l = line === undefined ? undefined : r.lines[line];
        const split = isSplit(r.lines, cf.key);
        const value = l ? (split ? (l.custom[cf.key] ?? null) : (r.custom[cf.key] ?? null)) : (r.custom[cf.key] ?? null);
        const flag = f(r, `custom.${cf.key}`) && (!l || !split || value === null);
        return (
          <td key={cf.key} className="nowrap">
            <Cell id={r.id} field={l ? "lineCustom" : "custom"} line={l ? line : undefined} fieldKey={cf.key} kind={cf.values.length ? "choice" : "text"} listId={`custom-${cf.key}`} label={l ? `Item ${line! + 1} ${cf.label.toLowerCase()}` : cf.label} value={value} display={value} flag={flag} missing={`Add ${cf.label.toLowerCase()}`} editable={r.canEdit && !busy(r)} />
          </td>
        );
      })}
    </>
  );
  const customHeads = fields.map((cf) => <th key={cf.key} scope="col">{cf.label}</th>);
  const C = {
    supplier: (r: EntryRow) => <Cell id={r.id} field="supplier" kind="text" label="Supplier" value={r.supplier} display={r.supplier} flag={f(r, "supplier") || (!r.supplier && !busy(r))} editable={r.canEdit} />,
    billNo: (r: EntryRow) => <Cell id={r.id} field="billNo" kind="text" label="Bill number" value={r.billNo} display={r.billNo} flag={f(r, "billNo")} editable={r.canEdit} />,
    date: (r: EntryRow) =>
      busy(r) ? <span className="muted">Processing</span> : (
        <Cell id={r.id} field="date" kind="date" label="Bill date" value={r.dateIso} display={shortDay(billDate(r))} flag={f(r, "date") || (!r.date && !r.noDate)} editable={r.canEdit} noDateAllowed />
      ),
    account: (r: EntryRow) => <Cell id={r.id} field="category" kind="account" label="Account" value={r.category} display={r.category} flag={f(r, "category")} missing="Choose an account" editable={r.canEdit} />,
    money: (r: EntryRow, k: "subtotal" | "vat" | "total", label: string) => (
      <Cell id={r.id} field={k} kind="money" label={label} value={r[k]} display={r[k] === null ? null : amount(r[k])} flag={f(r, k) || (k === "total" && r[k] === null && !busy(r))} editable={r.canEdit} />
    ),
  };
  const BillNo = ({ r }: { r: EntryRow }) => (
    <Link href={`/app/documents/${r.id}`} className={`bill-link${f(r, "billNo") ? " attn" : ""}`}>{r.billNo ?? (r.status.label === "Processing" ? "…" : "No number")}</Link>
  );
  const due = (r: EntryRow) => (r.paymentStatus === "paid" ? <span className="muted">Paid</span> : busy(r) ? "" : <span className={f(r, "date") ? "attn" : undefined}>{shortDay(billDate(r)) ?? ""}</span>);

  return (
    <>
      <header className="page-head">
        <div className="title-row">
          <h1 className="page-title">Purchase statement</h1>
          <PeriodPicker years={yearOptions(all.map((r) => r.month))} year={period.year} month={period.month} />
        </div>
        <Link href={`/app/exports?${periodQuery(period)}`} className="btn btn-primary">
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
          <input type="hidden" name="year" value={String(period.year)} />
          {period.year !== "all" && <input type="hidden" name="month" value={String(period.month)} />}
          <input type="hidden" name="view" value={view} />
          <label className="search-box">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <span className="sr-only">Search</span>
            <input name="q" type="search" placeholder={fields.length ? `Search supplier, bill, item or ${fields[0].label.toLowerCase()}` : "Search supplier, bill or item"} defaultValue={sp.q ?? ""} />
          </label>
          {q && <Link href={`/app/statement?${periodQuery(period)}&view=${view}`} className="btn btn-quiet">Clear</Link>}
        </form>

        {bills.some((r) => r.canEdit) && <p className="muted small table-hint">Click a value to change it. Press ✓ beside a value in red if it&rsquo;s right as it is.{fields.length > 0 && (view === "lines" ? ` One receipt for several ${fields[0].label.toLowerCase()}s? Set the ${fields[0].label.toLowerCase()} on each item.` : ` One receipt for several ${fields[0].label.toLowerCase()}s? Open Line items and set the ${fields[0].label.toLowerCase()} on each item.`)}</p>}
        <datalist id="account-list">{accounts.map((a) => <option key={a} value={a} />)}</datalist>
        {fields.filter((cf) => cf.values.length).map((cf) => <datalist key={cf.key} id={`custom-${cf.key}`}>{cf.values.map((v) => <option key={v} value={v} />)}</datalist>)}
        {bills.length === 0 ? (
          <p className="empty" style={{ margin: 0 }}>{q ? "Nothing matches." : `No bills for ${periodLabel(period)} yet.`}</p>
        ) : (
          <div className="table-scroll">
            {view === "lines" ? (
              <table className="statement">
                <thead>
                  <tr>
                    <th scope="col">Bill no.</th><th scope="col">Supplier</th>{customHeads}<th scope="col">Bill date</th><th scope="col">Due date</th>
                    <th scope="col">Description</th><th scope="col">Account</th><th scope="col" className="r">Amount</th><th scope="col">VAT code</th><th scope="col" className="r">VAT</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.flatMap((r) => {
                    const flaggedLines = f(r, "lines");
                    const lines = r.lines.length ? r.lines : [null];
                    return lines.map((l, i) => (
                      <tr key={`${r.id}-${i}`} className={`${r.status.tone === "error" ? "row-attn" : ""}${i === 0 ? " bill-start" : ""}`}>
                        <td><BillNo r={r} /></td>
                        <td>{i === 0 ? C.supplier(r) : <span className="muted">{r.supplier}</span>}</td>
                        <CustomCells r={r} line={l ? i : undefined} />
                        <td className="nowrap">{i === 0 ? C.date(r) : <span className="muted">{shortDay(billDate(r))}</span>}</td>
                        <td className="nowrap">{due(r)}</td>
                        <td className="wrap">
                          {l ? (
                            <>
                              <Cell id={r.id} field="lineDescription" line={i} kind="text" label={`Item ${i + 1} description`} value={l.plain} display={l.plain || null} flag={flaggedLines && l.confidence < 0.85} missing="No description" editable={r.canEdit} />
                              {l.description && l.description !== l.plain && <span className="printed" title="As printed on the receipt">{l.description}</span>}
                            </>
                          ) : r.status.label === "Processing" ? <span className="muted">Being read</span> : <span className="attn missing">No items read</span>}
                        </td>
                        <td className="small">
                          {l ? (
                            <Cell id={r.id} field="lineAccount" line={i} kind="account" label={`Item ${i + 1} account`} value={l.account ?? r.category} display={l.account ?? r.category} flag={!l.account && f(r, "category")} editable={r.canEdit} />
                          ) : i === 0 ? C.account(r) : null}
                        </td>
                        <td className="r num">{l ? <Cell id={r.id} field="lineAmount" line={i} kind="money" label={`Item ${i + 1} amount`} value={l.amount} display={l.amount === null ? null : amount(l.amount)} flag={flaggedLines && (l.amount === null || l.confidence < 0.85)} editable={r.canEdit} /> : C.money(r, "total", "Total")}</td>
                        <td>{l ? vatCodeLabel(l.taxCode) : ""}</td>
                        <td className="r num">{l ? (l.taxAmount === null ? (l.taxCode === "NO_VAT" ? "0.00" : "") : amount(l.taxAmount)) : C.money(r, "vat", "VAT")}</td>
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            ) : (
              <table className="statement">
                <thead>
                  <tr>
                    <th scope="col">Bill no.</th><th scope="col">Supplier</th>{customHeads}<th scope="col">Bill date</th><th scope="col">Due date</th>
                    <th scope="col">Account</th><th scope="col" className="r">Subtotal</th><th scope="col" className="r">VAT</th><th scope="col" className="r">Total</th><th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className={r.status.tone === "error" ? "row-attn" : undefined}>
                      <td><BillNo r={r} /></td>
                      <td>{C.supplier(r)}</td>
                      <CustomCells r={r} />
                      <td className="nowrap">{C.date(r)}</td>
                      <td className="nowrap">{due(r)}</td>
                      <td className="small wrap">{C.account(r)}</td>
                      <td className="r num">{C.money(r, "subtotal", "Subtotal")}</td>
                      <td className="r num">{C.money(r, "vat", "VAT")}</td>
                      <td className="r num strong">{C.money(r, "total", "Total")}</td>
                      <td><span className="status-cell"><span className={`pill pill-${r.status.tone}`}>{r.status.label}</span>{r.status.label === "Needs attention" && r.canEdit && <ConfirmBill id={r.id} />}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {bills.length > shown.length && (
          <div className="show-more">
            <span className="muted small">Showing {shown.length} of {bills.length} bills. The totals below cover all of them.</span>
            <Link href={link(view, `&show=${show + PAGE}`)} className="btn btn-quiet" scroll={false}>Show {Math.min(PAGE, bills.length - shown.length)} more</Link>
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

      {fields.length > 0 && bills.length > 0 && fields.map((cf) => {
        // Totals by value, for reconciling each unit, job or vehicle (ADM-08). BBD bills only, like the totals above.
        // Each item's amount and VAT go to its own unit, so a split receipt counts in each (ADM-09).
        const ids = new Set(bbd.map((r) => r.id));
        const tax = taxNames((lists?.taxCodes ?? []).map((t) => ({ name: t.name, rate: t.rate === null ? null : Number(t.rate) })));
        const byValue = totalsByField(raw.filter((e) => ids.has(e.id)).map((e) => toExportBill(e, fields)), tax, fields.indexOf(cf));
        const groups = new Map([...byValue].map(([k, g]) => [k, { bills: g.bills.size, subtotal: g.subtotal, vat: g.vat, total: g.total }]));
        const rows = [...groups].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, undefined, { numeric: true })));
        return (
          <section key={cf.key} className="card card-flush" aria-labelledby={`by-${cf.key}`}>
            <h2 id={`by-${cf.key}`} className="card-title" style={{ padding: "14px 16px 0", margin: 0, fontSize: 17 }}>By {cf.label.toLowerCase()} · {periodLabel(period)}</h2>
            <div className="table-scroll">
              <table className="statement by-field">
                <thead><tr><th scope="col">{cf.label}</th><th scope="col" className="r">Bills</th><th scope="col" className="r hide-sm">Subtotal</th><th scope="col" className="r hide-sm">VAT</th><th scope="col" className="r">Total</th></tr></thead>
                <tbody>
                  {rows.map(([k, g]) => (
                    <tr key={k || "none"} className={k ? undefined : "row-attn"}>
                      <td>{k ? <Link href={`/app/statement?${periodQuery(period)}&view=lines&q=${encodeURIComponent(k)}`}>{k}</Link> : <span className="attn">No {cf.label.toLowerCase()}</span>}</td>
                      <td className="r num">{g.bills}</td>
                      <td className="r num hide-sm">{amount(g.subtotal)}</td>
                      <td className="r num hide-sm">{amount(g.vat)}</td>
                      <td className="r num strong">{amount(g.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
