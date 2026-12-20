"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { looksRight, saveEntry } from "@/app/app/documents/actions";
import { amount, type EntryRow } from "./format";

type LineDraft = { description: string; quantity: string; amount: string };

const toText = (n: number | null) => (n === null ? "" : n.toFixed(2));
const toNum = (s: string): number | null => {
  const t = s.replace(/[,\s$]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

/**
 * Correct or fill in an entry (POR-05). Fields that need a look are highlighted with the reason,
 * and the totals are added up as you type so mismatches are easy to spot.
 */
export function EntryEditor({
  row,
  categories,
  suppliers,
  startOpen,
  children,
}: {
  row: EntryRow;
  categories: string[];
  suppliers: string[];
  startOpen: boolean;
  /** The entry as read-only details, shown while not editing. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [f, setF] = useState({
    supplier: row.supplier ?? "",
    date: row.dateIso ?? "",
    noDate: row.noDate,
    billNo: row.billNo ?? "",
    category: row.category ?? "",
    paymentStatus: row.paymentStatus ?? "",
    subtotal: toText(row.subtotal),
    vat: toText(row.vat),
    total: toText(row.total),
  });
  const [lines, setLines] = useState<LineDraft[]>(
    row.lines.map((l) => ({ description: l.description, quantity: l.quantity === null ? "" : String(l.quantity), amount: toText(l.amount) })),
  );
  const flagged = new Set(row.flagFields);
  const set = (k: Exclude<keyof typeof f, "noDate">) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const cls = (k: string) => (flagged.has(k) || fieldErrors[k] ? "field flagged" : "field");

  const sub = toNum(f.subtotal), vat = toNum(f.vat), tot = toNum(f.total);
  const linesSum = lines.reduce((t, l) => t + (toNum(l.amount) || 0), 0);
  const addsUp = sub !== null && vat !== null && tot !== null && !Number.isNaN(sub + vat + tot) ? Math.abs(sub + vat - tot) <= 0.02 : null;

  const save = async () => {
    const numbers = { subtotal: toNum(f.subtotal), vat: toNum(f.vat), total: toNum(f.total) };
    const bad = Object.entries(numbers).filter(([, v]) => Number.isNaN(v)).map(([k]) => k);
    const badLines = lines.some((l) => Number.isNaN(toNum(l.amount)) || Number.isNaN(toNum(l.quantity)));
    if (bad.length || badLines) {
      setFieldErrors(Object.fromEntries([...bad.map((k) => [k, "Enter a number, like 12.50"]), ...(badLines ? [["lines", "Amounts and quantities must be numbers"]] : [])]));
      setError("Check the highlighted fields.");
      return;
    }
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const res = await saveEntry(row.id, {
        supplier: f.supplier.trim() || null,
        date: f.noDate ? null : f.date || null,
        noDate: f.noDate,
        billNo: f.billNo.trim() || null,
        category: f.category.trim() || null,
        paymentStatus: f.paymentStatus === "paid" || f.paymentStatus === "unpaid" ? f.paymentStatus : null,
        ...numbers,
        lines: lines.map((l) => ({ description: l.description.trim(), quantity: toNum(l.quantity), amount: toNum(l.amount) })),
      });
      if (!res.ok) {
        setError(res.error ?? "Couldn't save.");
        setFieldErrors(res.fieldErrors ?? {});
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const markRight = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await looksRight(row.id);
      if (!res.ok) return setError(res.error ?? "Couldn't save.");
      router.refresh();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const needsLook = row.status.label === "Needs attention";

  if (!open) {
    return (
      <>
      {children}
      <div className="editor-actions">
        <button type="button" className="btn btn-primary" onClick={() => setOpen(true)} disabled={!row.canEdit}>
          {row.status.label === "Couldn't read" ? "Fill it in" : needsLook ? "Fix it" : "Edit"}
        </button>
        {needsLook && (
          <button type="button" className="btn" onClick={markRight} disabled={busy}>
            {busy ? "Saving…" : "It looks right"}
          </button>
        )}
        {error && <p className="notice notice-error" role="alert" style={{ margin: 0 }}>{error}</p>}
      </div>
      </>
    );
  }

  const hint = (k: string, text?: string) =>
    fieldErrors[k] ? <span className="field-hint err">{fieldErrors[k]}</span> : flagged.has(k) && text ? <span className="field-hint">{text}</span> : null;

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      aria-label="Edit entry"
    >
      <div className="editor-grid">
        <label className={cls("supplier")}>
          Supplier
          <input value={f.supplier} onChange={set("supplier")} list="supplier-list" autoComplete="off" />
          {hint("supplier", "Check the supplier")}
        </label>
        <div className={f.noDate ? "field" : cls("date")}>
          <label htmlFor={`date-${row.id}`}>Date</label>
          <input id={`date-${row.id}`} type="date" value={f.noDate ? "" : f.date} onChange={set("date")} disabled={f.noDate} />
          <label className="no-date">
            <input type="checkbox" checked={f.noDate} onChange={(e) => setF({ ...f, noDate: e.target.checked, date: e.target.checked ? "" : f.date })} />
            No date on this receipt
          </label>
          {!f.noDate && hint("date", "Enter the date, or tick \"No date on this receipt\"")}
        </div>
        <label className={cls("billNo")}>
          Bill or receipt number
          <input value={f.billNo} onChange={set("billNo")} autoComplete="off" />
          {hint("billNo", "Check the number")}
        </label>
        <label className="field">
          Category
          <input value={f.category} onChange={set("category")} list="category-list" autoComplete="off" />
        </label>
        <label className="field">
          Paid or unpaid
          <select value={f.paymentStatus} onChange={set("paymentStatus")}>
            <option value="">Not sure</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid (a bill to pay)</option>
          </select>
        </label>
      </div>

      <fieldset className={`editor-lines${flagged.has("lines") || fieldErrors.lines ? " flagged" : ""}`}>
        <legend>Items</legend>
        {(flagged.has("lines") || fieldErrors.lines) && <span className="field-hint err">{fieldErrors.lines ?? "Check the items against the receipt"}</span>}
        <div className="line-head" aria-hidden="true"><span>Item</span><span>Qty</span><span>Amount</span><span /></div>
        {lines.map((l, i) => (
          <div className="line-row" key={i}>
            <input aria-label={`Item ${i + 1}`} placeholder="Item" value={l.description} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
            <input aria-label={`Quantity for item ${i + 1}`} placeholder="Qty" inputMode="decimal" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
            <input aria-label={`Amount for item ${i + 1}`} placeholder="Amount" inputMode="decimal" className="num" value={l.amount} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            <button type="button" className="btn btn-quiet line-remove" aria-label={`Remove item ${i + 1}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <div className="line-foot">
          <button type="button" className="btn btn-quiet" onClick={() => setLines([...lines, { description: "", quantity: "", amount: "" }])}>+ Add an item</button>
          {lines.length > 0 && <span className="muted small">Items add up to <span className="num">{amount(linesSum)}</span></span>}
        </div>
      </fieldset>

      <div className="editor-totals">
        <label className={cls("subtotal")}>
          Subtotal
          <input inputMode="decimal" className="num" value={f.subtotal} onChange={set("subtotal")} />
          {hint("subtotal", "Check this")}
        </label>
        <label className={cls("vat")}>
          VAT
          <input inputMode="decimal" className="num" value={f.vat} onChange={set("vat")} />
          {hint("vat", "Check the VAT")}
        </label>
        <label className={cls("total")}>
          Total
          <input inputMode="decimal" className="num" value={f.total} onChange={set("total")} />
          {hint("total", "Check the total")}
        </label>
      </div>
      {addsUp !== null && (
        <p className={`small ${addsUp ? "adds-up" : "no-add"}`} role="status">
          {addsUp ? "✓ Subtotal and VAT add up to the total." : "Subtotal and VAT don't add up to the total yet."}
        </p>
      )}

      <datalist id="category-list">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="supplier-list">{suppliers.map((c) => <option key={c} value={c} />)}</datalist>

      {error && <p className="notice notice-error" role="alert" style={{ margin: 0 }}>{error}</p>}
      <div className="editor-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
