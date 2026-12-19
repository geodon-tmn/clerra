"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { deleteReceipts } from "@/app/app/receipts/actions";
import { amount, rowReasons, type EntryRow } from "./format";

const Clip = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a2 2 0 0 1-2.8-2.8l7.9-7.9" /></svg>
);

function Attachment({ r, size }: { r: EntryRow; size: number }) {
  return (
    <a className="attach" href={`/api/documents/${r.id}/file`} target="_blank" rel="noopener noreferrer" title={`Open ${r.fileName}`} aria-label={`Open the receipt file ${r.fileName}`}>
      {r.isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/documents/${r.id}/preview?w=${size * 3}`} alt="" width={size} height={size} loading="lazy" />
      ) : (
        <span className="attach-kind">{r.fileKind}</span>
      )}
      <Clip />
    </a>
  );
}

function Lines({ r }: { r: EntryRow }) {
  if (!r.lines.length) return <p className="muted small" style={{ margin: 0 }}>No items were listed on this receipt.</p>;
  return (
    <table className="lines">
      <thead><tr><th scope="col">Item</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Amount</th></tr></thead>
      <tbody>
        {r.lines.map((l, i) => (
          <tr key={i}><td>{l.description}</td><td className="r num">{l.quantity ?? ""}</td><td className="r num">{amount(l.amount)}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The business's receipts as a table of entries (POR-04): what was read from each, with the
 * receipt attached. A table with expandable items on wider screens; cards on phones.
 */
export function EntriesTable({ rows, showTotals = true, selectable = false }: { rows: EntryRow[]; showTotals?: boolean; selectable?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)));
  // The confirmation is part of the page, not a browser pop-up (pop-ups are blocked in some places).
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await deleteReceipts([...picked]);
      if (res.error) throw new Error(res.error);
      setPicked(new Set());
      setAsking(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message || "Couldn't delete. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const extra = selectable ? 1 : 0;
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const read = rows.filter((r) => r.total !== null && r.currency === "BBD");
  const sum = (k: "subtotal" | "vat" | "total") => read.reduce((t, r) => t + (r[k] ?? 0), 0);
  const otherCurrency = rows.some((r) => r.total !== null && r.currency !== "BBD");

  return (
    <div className="entries">
      {selectable && picked.size > 0 && (
        <div className="bulk-bar" role="region" aria-label="Selected receipts">
          {asking ? (
            <>
              <span>
                Delete {picked.size} {picked.size === 1 ? "receipt" : "receipts"}? {picked.size === 1 ? "It" : "They"}&rsquo;ll be removed from your receipts and won&rsquo;t be exported.
              </span>
              <button type="button" className="btn btn-danger" onClick={remove} disabled={busy} autoFocus>{busy ? "Deleting…" : "Yes, delete"}</button>
              <button type="button" className="btn btn-quiet" onClick={() => setAsking(false)} disabled={busy}>Keep</button>
            </>
          ) : (
            <>
              <span><strong>{picked.size}</strong> selected</span>
              <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>Delete</button>
              <button type="button" className="btn btn-quiet" onClick={() => setPicked(new Set())}>Cancel</button>
            </>
          )}
        </div>
      )}
      {error && <p className="notice notice-error" role="alert" style={{ margin: 12 }}>{error}</p>}
      <div className="entries-table-wrap">
        <table className="entries-table">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Items</span></th>
              {selectable && (
                <th scope="col" className="pick">
                  <input type="checkbox" checked={allPicked} onChange={pickAll} aria-label="Select all receipts" />
                </th>
              )}
              <th scope="col">Date</th>
              <th scope="col">Supplier</th>
              <th scope="col">Bill no.</th>
              <th scope="col" className="col-wide">Category</th>
              <th scope="col" className="r col-wide">Subtotal</th>
              <th scope="col" className="r">VAT</th>
              <th scope="col" className="r">Total</th>
              <th scope="col">Status</th>
              <th scope="col">Receipt</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.id}>
                <tr className={open.has(r.id) ? "is-open" : undefined}>
                  <td>
                    <button type="button" className="expand" aria-expanded={open.has(r.id)} aria-label={`${open.has(r.id) ? "Hide" : "Show"} items for ${r.supplier ?? r.fileName}`} onClick={() => toggle(r.id)} disabled={!r.lines.length}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                    </button>
                  </td>
                  {selectable && (
                    <td className="pick">
                      <input type="checkbox" checked={picked.has(r.id)} onChange={() => pick(r.id)} aria-label={`Select ${r.supplier ?? r.fileName}`} />
                    </td>
                  )}
                  <td className="nowrap">{r.date ?? <span className="muted">Sent {r.sent}</span>}</td>
                  <td className="supplier">
                    <Link href={`/app/receipts/${r.id}`}>{r.supplier ?? r.fileName}</Link>{r.paid && <span className="muted small"> · {r.paid}</span>}
                    {rowReasons(r) && <span className={`row-reasons tone-${r.status.tone}`}>{rowReasons(r)}</span>}
                  </td>
                  <td>{r.billNo ?? ""}</td>
                  <td className="small col-wide">{r.category ?? ""}</td>
                  <td className="r num col-wide">{amount(r.subtotal)}</td>
                  <td className="r num">{amount(r.vat)}</td>
                  <td className="r num strong">{r.total !== null && r.currency !== "BBD" ? `${r.currency} ` : ""}{amount(r.total)}</td>
                  <td>
                    <span className={`badge badge-${r.status.tone}`} title={r.status.reasons.join("\n")}>{r.status.label}</span>
                    {(r.status.label === "Needs a look" || r.status.label === "Couldn't read") && (
                      <Link className="fix-link" href={`/app/receipts/${r.id}`}>{r.status.label === "Couldn't read" ? "Fill in" : "Fix"}</Link>
                    )}
                  </td>
                  <td><Attachment r={r} size={32} /></td>
                </tr>
                {open.has(r.id) && (
                  <tr className="entry-lines">
                    <td />
                    <td colSpan={9 + extra} className="lines-cell">
                      {r.status.reasons.length > 0 && <p className="reason">{r.status.reasons.join(" ")}</p>}
                      <Lines r={r} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
          {showTotals && read.length > 0 && (
            <tfoot>
              <tr>
                <td />
                {selectable && <td />}
                <th scope="row" colSpan={3}>Total of {read.length} {read.length === 1 ? "receipt" : "receipts"} (BBD){otherCurrency ? ", other currencies not included" : ""}</th>
                <td className="col-wide" />
                <td className="r num col-wide">{amount(sum("subtotal"))}</td>
                <td className="r num">{amount(sum("vat"))}</td>
                <td className="r num strong">{amount(sum("total"))}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <ul className="entry-cards">
        {rows.map((r) => (
          <li key={r.id} className={`entry-card${selectable ? " selectable" : ""}`}>
            {selectable && <input type="checkbox" className="ec-pick" checked={picked.has(r.id)} onChange={() => pick(r.id)} aria-label={`Select ${r.supplier ?? r.fileName}`} />}
            <Attachment r={r} size={48} />
            <Link href={`/app/receipts/${r.id}`} className="ec-main">
              <span className="ec-title">{r.supplier ?? r.fileName}</span>
              <span className="ec-sub">{[r.date ?? `Sent ${r.sent}`, r.billNo && `No. ${r.billNo}`, r.category].filter(Boolean).join(" · ")}</span>
              {rowReasons(r) && <span className={`ec-reason tone-${r.status.tone}`}>{rowReasons(r)}</span>}
            </Link>
            <span className="ec-side">
              <span className="ec-total num">{r.total !== null ? `${r.currency !== "BBD" ? r.currency + " " : ""}${amount(r.total)}` : ""}</span>
              <span className={`badge badge-${r.status.tone}`}>{r.status.label}</span>
            </span>
          </li>
        ))}
        {showTotals && read.length > 0 && (
          <li className="entry-cards-total"><span>Total of {read.length} (BBD)</span><span className="num">{amount(sum("total"))}</span></li>
        )}
      </ul>
    </div>
  );
}
