"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { deleteReceipts } from "@/app/app/documents/actions";
import { amount, billDate, rowReasons, shortDay, type EntryRow } from "./format";

const Clip = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a2 2 0 0 1-2.8-2.8l7.9-7.9" /></svg>
);

/** How a document arrived, as an icon and word. */
export function Source({ source }: { source: string }) {
  const icon =
    source === "whatsapp" ? (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" /><path d="M9 9.5c.5 2 2.5 4 4.5 4.5l1.2-1.2 2 1-.4 1.6c-3.7.2-7.9-3.9-7.7-7.7L10.2 7l1 2z" /></svg>
    ) : source === "email" ? (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>
    ) : (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 16V5M7 10l5-5 5 5M4 19h16" /></svg>
    );
  return <span className="source">{icon}{source === "whatsapp" ? "WhatsApp" : source === "email" ? "Email" : "Upload"}</span>;
}

/** A status pill: green Ready, red Needs attention / Couldn't read, grey Processing. */
export function StatusPill({ r }: { r: Pick<EntryRow, "status"> }) {
  return <span className={`pill pill-${r.status.tone}`} title={r.status.reasons.join("\n")}>{r.status.label}</span>;
}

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

/**
 * A value in a cell. Values that need attention are red; a value that's needed but wasn't found
 * reads "Missing" in red. Everything read is shown, however unsure the reading.
 */
export function Val({ v, flag, missing = "Missing" }: { v: string | null; flag?: boolean; missing?: string }) {
  if (v === null || v === "") return flag ? <span className="attn missing">{missing}</span> : <span className="muted">–</span>;
  return flag ? <span className="attn">{v}</span> : <>{v}</>;
}

function Lines({ r }: { r: EntryRow }) {
  if (!r.lines.length) return <p className="muted small" style={{ margin: 0 }}>No items were listed on this receipt.</p>;
  const flagged = r.flagFields.includes("lines");
  return (
    <table className="lines">
      <thead><tr><th scope="col">Item</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Amount</th></tr></thead>
      <tbody>
        {r.lines.map((l, i) => (
          <tr key={i} className={flagged && l.confidence < 0.85 ? "attn-row" : undefined}>
            <td>
              {l.plain || l.description || <span className="attn missing">No description</span>}
              {l.description && l.description !== l.plain && <span className="printed">{l.description}</span>}
            </td>
            <td className="r num">{l.quantity ?? ""}</td>
            <td className="r num"><Val v={l.amount === null ? null : amount(l.amount)} flag={flagged && (l.amount === null || l.confidence < 0.85)} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The business's documents as a table of entries (POR-04): everything read from each, with the
 * receipt attached and what needs attention in red. Cards on phones.
 */
export function EntriesTable({ rows, showTotals = true, selectable = false }: { rows: EntryRow[]; showTotals?: boolean; selectable?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pick = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)));
  const extra = selectable ? 1 : 0;
  const read = rows.filter((r) => r.total !== null && r.currency === "BBD");
  const sum = (k: "subtotal" | "vat" | "total") => read.reduce((t, r) => t + (r[k] ?? 0), 0);
  const otherCurrency = rows.some((r) => r.total !== null && r.currency !== "BBD");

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

  const f = (r: EntryRow, k: string) => r.flagFields.includes(k);

  return (
    <div className="entries">
      {selectable && picked.size > 0 && (
        <div className="bulk-bar" role="region" aria-label="Selected documents">
          {asking ? (
            <>
              <span>Delete {picked.size} {picked.size === 1 ? "document" : "documents"}? {picked.size === 1 ? "It" : "They"}&rsquo;ll be removed from your documents and won&rsquo;t be exported.</span>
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
              {selectable && <th scope="col" className="pick"><input type="checkbox" checked={allPicked} onChange={pickAll} aria-label="Select all documents" /></th>}
              <th scope="col">Supplier</th>
              <th scope="col">Bill no.</th>
              <th scope="col">Date</th>
              <th scope="col" className="col-wide">Account</th>
              <th scope="col" className="r col-wide">Subtotal</th>
              <th scope="col" className="r">VAT</th>
              <th scope="col" className="r">Total</th>
              <th scope="col" className="col-wide">Source</th>
              <th scope="col">Status</th>
              <th scope="col">Receipt</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.id}>
                <tr className={`${open.has(r.id) ? "is-open " : ""}${r.status.tone === "error" ? "row-attn" : ""}`}>
                  <td>
                    <button type="button" className="expand" aria-expanded={open.has(r.id)} aria-label={`${open.has(r.id) ? "Hide" : "Show"} items for ${r.supplier ?? r.fileName}`} onClick={() => toggle(r.id)} disabled={!r.lines.length}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                    </button>
                  </td>
                  {selectable && <td className="pick"><input type="checkbox" checked={picked.has(r.id)} onChange={() => pick(r.id)} aria-label={`Select ${r.supplier ?? r.fileName}`} /></td>}
                  <td className="supplier">
                    <Link href={`/app/documents/${r.id}`} className={f(r, "supplier") ? "attn" : undefined}>{r.supplier ?? (f(r, "supplier") ? "Supplier missing" : r.fileName)}</Link>
                    {rowReasons(r) && <span className="row-reasons">{rowReasons(r)}</span>}
                  </td>
                  <td><Val v={r.billNo} flag={f(r, "billNo")} /></td>
                  <td className="nowrap">
                    {r.status.label === "Processing" ? <span className="muted">Sent {r.sent}</span> : <Val v={shortDay(billDate(r))} flag={f(r, "date")} />}
                  </td>
                  <td className="small col-wide"><Val v={r.category} /></td>
                  <td className="r num col-wide"><Val v={r.subtotal === null ? null : amount(r.subtotal)} flag={f(r, "subtotal")} /></td>
                  <td className="r num"><Val v={r.vat === null ? null : amount(r.vat)} flag={f(r, "vat")} /></td>
                  <td className="r num strong">
                    {r.total !== null && r.currency !== "BBD" ? `${r.currency} ` : ""}
                    <Val v={r.total === null ? null : amount(r.total)} flag={f(r, "total") || (r.status.label !== "Processing" && r.total === null)} />
                  </td>
                  <td className="col-wide"><Source source={r.source} /></td>
                  <td>
                    <StatusPill r={r} />
                    {(r.status.label === "Needs attention" || r.status.label === "Couldn't read") && (
                      <Link className="fix-link" href={`/app/documents/${r.id}`}>{r.status.label === "Couldn't read" ? "Fill in" : "Review"}</Link>
                    )}
                  </td>
                  <td><Attachment r={r} size={32} /></td>
                </tr>
                {open.has(r.id) && (
                  <tr className="entry-lines">
                    <td />
                    <td colSpan={11 + extra - 1} className="lines-cell">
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
                <th scope="row" colSpan={3}>{read.length} {read.length === 1 ? "document" : "documents"} (BBD){otherCurrency ? ", other currencies not included" : ""}</th>
                <td className="col-wide" />
                <td className="r num col-wide">{amount(sum("subtotal"))}</td>
                <td className="r num">{amount(sum("vat"))}</td>
                <td className="r num strong">{amount(sum("total"))}</td>
                <td className="col-wide" />
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <ul className="entry-cards">
        {rows.map((r) => (
          <li key={r.id} className={`entry-card${selectable ? " selectable" : ""}${r.status.tone === "error" ? " card-attn" : ""}`}>
            {selectable && <input type="checkbox" className="ec-pick" checked={picked.has(r.id)} onChange={() => pick(r.id)} aria-label={`Select ${r.supplier ?? r.fileName}`} />}
            <Attachment r={r} size={48} />
            <Link href={`/app/documents/${r.id}`} className="ec-main">
              <span className={`ec-title${f(r, "supplier") ? " attn" : ""}`}>{r.supplier ?? r.fileName}</span>
              <span className="ec-sub">
                {r.status.label === "Processing" ? `Sent ${r.sent}` : <Val v={shortDay(billDate(r))} flag={f(r, "date")} missing="Date missing" />}
                {r.billNo && ` · No. ${r.billNo}`}
                {r.category && ` · ${r.category}`}
              </span>
              {rowReasons(r) && <span className="ec-reason">{rowReasons(r)}</span>}
            </Link>
            <span className="ec-side">
              <span className="ec-total num">
                {r.total !== null ? <Val v={`${r.currency !== "BBD" ? r.currency + " " : ""}${amount(r.total)}`} flag={f(r, "total")} /> : r.status.label === "Processing" ? "" : <span className="attn missing">Missing</span>}
              </span>
              <StatusPill r={r} />
            </span>
          </li>
        ))}
        {showTotals && read.length > 0 && (
          <li className="entry-cards-total"><span>{read.length} {read.length === 1 ? "document" : "documents"} (BBD)</span><span className="num">{amount(sum("total"))}</span></li>
        )}
      </ul>
    </div>
  );
}
