import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { amount, toRow } from "@/components/app/entries";
import { DeleteReceiptButton } from "@/components/app/DeleteReceiptButton";
import { appContext } from "@/lib/app";
import { listEntries } from "@/lib/documents";

/** One entry: what was read, its items, and the receipt attached (POR-04, POR-07). */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, client } = await appContext();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !client) notFound();
  const entry = (await listEntries(await getDb(), user, client.id)).find((e) => e.id === id);
  if (!entry) notFound();
  const r = toRow(entry);
  const isPdf = entry.mimeType === "application/pdf";
  const sent = entry.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" });
  const cur = r.currency !== "BBD" ? `${r.currency} ` : "BBD ";

  return (
    <>
      <Link href="/app/receipts" className="small">← Receipts</Link>
      <header className="app-head row-between">
        <h1 className="display" style={{ wordBreak: "break-word" }}>{r.supplier ?? r.fileName}</h1>
        <span className={`badge badge-${r.status.tone}`}>{r.status.label}</span>
      </header>
      {r.status.reasons.length > 0 && (
        <div className={`notice ${r.status.tone === "error" ? "notice-error" : "notice-warn"}`} role="status">
          <ul className="reasons">{r.status.reasons.map((t) => <li key={t}>{t}</li>)}</ul>
          {r.duplicateOf && <Link href={`/app/receipts/${r.duplicateOf}`}>See the earlier receipt</Link>}
        </div>
      )}
      {r.status.label === "Reading…" && <div className="notice" role="status">Reading this receipt. It fills in here in a moment.</div>}

      <div className="doc-detail">
        <section className="card stack" aria-labelledby="entry-h">
          <h2 id="entry-h" style={{ margin: 0 }}>Entry</h2>
          <dl className="facts">
            <div><dt>Supplier</dt><dd>{r.supplier ?? "–"}</dd></div>
            <div><dt>Date</dt><dd>{r.date ?? "–"}</dd></div>
            <div><dt>Bill number</dt><dd>{r.billNo ?? "–"}</dd></div>
            <div><dt>Category</dt><dd>{r.category ?? "–"}</dd></div>
            <div><dt>Paid or unpaid</dt><dd>{r.paid ?? "–"}</dd></div>
            <div><dt>Subtotal</dt><dd className="num">{r.subtotal !== null ? cur + amount(r.subtotal) : "–"}</dd></div>
            <div><dt>VAT</dt><dd className="num">{r.vat !== null ? cur + amount(r.vat) : "–"}</dd></div>
            <div className="facts-total"><dt>Total</dt><dd className="num">{r.total !== null ? cur + amount(r.total) : "–"}</dd></div>
          </dl>
          {r.lines.length > 0 && (
            <>
              <h3 style={{ margin: 0 }}>Items</h3>
              <table className="lines">
                <thead><tr><th scope="col">Item</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Amount</th></tr></thead>
                <tbody>{r.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td className="r num">{l.quantity ?? ""}</td><td className="r num">{amount(l.amount)}</td></tr>)}</tbody>
              </table>
            </>
          )}
        </section>

        <section className="card doc-view" aria-labelledby="att-h">
          <h2 id="att-h" style={{ margin: 0 }}>Receipt</h2>
          {r.isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/documents/${r.id}/preview?w=1200`} alt={`Receipt: ${r.fileName}`} />
          ) : isPdf ? (
            <object data={`/api/documents/${r.id}/file`} type="application/pdf" aria-label={r.fileName}>
              <p className="muted">This PDF can&rsquo;t be shown here. <a href={`/api/documents/${r.id}/file`}>Open it</a>.</p>
            </object>
          ) : (
            <div className="empty">Spreadsheet: {r.fileName}</div>
          )}
          <a className="btn" href={`/api/documents/${r.id}/file?download`}>Download the receipt</a>
          <p className="muted small" style={{ margin: 0, wordBreak: "break-all" }}>{r.fileName} · sent {sent}</p>
        </section>
      </div>
      <div className="row-end">
        <DeleteReceiptButton id={r.id} label={r.supplier ? `the ${r.supplier} receipt` : r.fileName} />
      </div>
    </>
  );
}
