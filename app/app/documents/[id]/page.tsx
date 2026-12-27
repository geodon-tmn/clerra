import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { amount, toRow } from "@/components/app/entries";
import { EntryEditor } from "@/components/app/EntryEditor";
import { listImported } from "@/lib/clients";
import { DeleteReceiptButton } from "@/components/app/DeleteReceiptButton";
import { BackLink } from "@/components/app/BackLink";
import { appContext, clientEntries } from "@/lib/app";
import { currentExtraction } from "@/lib/documents";

/** One entry: what was read, its items, and the receipt attached (POR-04, POR-07). */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, client, acting } = await appContext();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !client) notFound();
  const db = await getDb();
  const entry = (await clientEntries()).find((e) => e.id === id);
  if (!entry) notFound();
  const lists = await listImported(db, user, client.id);
  const r = toRow(entry);
  const reading = await currentExtraction(db, entry).catch(() => null);
  const dateOrder = reading?.date_order && reading.date.value === r.dateIso ? reading.date_order : null;
  const match = reading?.supplier_match && reading.supplier.value === r.supplier ? reading.supplier_match : null;
  const isPdf = entry.mimeType === "application/pdf";
  const sent = entry.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" });
  const cur = r.currency !== "BBD" ? `${r.currency} ` : "BBD ";

  return (
    <>
      <BackLink />
      <header className="app-head row-between">
        <h1 className="display" style={{ wordBreak: "break-word" }}>{r.supplier ?? r.fileName}</h1>
        <span className={`badge badge-${r.status.tone}`}>{r.status.label}</span>
      </header>
      {r.status.reasons.length > 0 && (
        <div className="notice notice-error" role="status">
          <ul className="reasons">{r.status.reasons.map((t) => <li key={t}>{t}</li>)}</ul>
          {r.notReceipt && (!acting || user.role === "admin") && (
            <div style={{ marginTop: 8 }}>
              <DeleteReceiptButton id={r.id} label={r.fileName} notReceipt />
            </div>
          )}
          {r.duplicateOf && <Link href={`/app/documents/${r.duplicateOf}`}>See the earlier receipt</Link>}
        </div>
      )}
      {r.edited && r.status.label === "Ready" && <p className="muted small" style={{ margin: 0 }}>Corrected by {r.byClerra ? "Clerra" : "you"}. The original reading is kept.</p>}
      {r.status.label === "Processing" && <div className="notice" role="status">Reading this receipt. It fills in here in a moment.</div>}

      <div className="doc-detail">
        <section className="card stack" aria-labelledby="entry-h">
          <div className="row-between">
            <h2 id="entry-h" style={{ margin: 0 }}>Entry</h2>
          </div>
          {(() => {
            const details = (
              <>
          <dl className="facts">
                  <div className={r.flagFields.includes("supplier") ? "fact-flagged" : undefined}>
                    <dt>Supplier</dt>
                    <dd>
                      {r.supplier ?? "–"}
                      {match && (
                        <span className="muted small match-note">
                          {match.read ? `Read on the receipt as “${match.read}”. ` : "No name could be read. "}
                          {match.how === "name" ? "Matched to your supplier." : `Recognised from your earlier receipts (${match.reasons.join(", ")}).`}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className={r.flagFields.includes("date") ? "fact-flagged" : undefined}>
                    <dt>Date</dt>
                    <dd>
                      {r.date ?? (r.noDate ? "No date on the receipt" : "Missing")}
                      {dateOrder && reading?.date_as_printed && (
                        <span className="muted small match-note">
                          Printed as {reading.date_as_printed}, read {dateOrder.order === "MDY" ? "month first" : "day first"}: {dateOrder.basis}.
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className={r.flagFields.includes("billNo") ? "fact-flagged" : undefined}><dt>Bill number</dt><dd>{r.billNo ?? "–"}</dd></div>
                  <div><dt>Category</dt><dd>{r.category ?? "–"}</dd></div>
                  <div><dt>Paid or unpaid</dt><dd>{r.paid ?? "–"}</dd></div>
                  <div className={r.flagFields.includes("subtotal") ? "fact-flagged" : undefined}><dt>Subtotal</dt><dd className="num">{r.subtotal !== null ? cur + amount(r.subtotal) : "–"}</dd></div>
                  <div className={r.flagFields.includes("vat") ? "fact-flagged" : undefined}><dt>VAT</dt><dd className="num">{r.vat !== null ? cur + amount(r.vat) : "–"}</dd></div>
                  {entry.adjustments.map((a, i) => (
                    <div key={i}><dt>{a.description}</dt><dd className="num">{cur + amount(a.amount)}</dd></div>
                  ))}
                  <div className={`facts-total${r.flagFields.includes("total") ? " fact-flagged" : ""}`}><dt>Total</dt><dd className="num">{r.total !== null ? cur + amount(r.total) : "–"}</dd></div>
                </dl>
                {r.lines.length > 0 && (
                  <>
                    <h3 style={{ margin: 0 }} className={r.flagFields.includes("lines") ? "tone-warn" : undefined}>Items{r.flagFields.includes("lines") ? ": check these" : ""}</h3>
                    <table className="lines">
                      <thead><tr><th scope="col">Item</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Amount</th></tr></thead>
                      <tbody>
                        {r.lines.map((l, i) => (
                          <tr key={i}>
                            <td>
                              {l.plain || l.description}
                              {l.description && l.description !== l.plain && <span className="printed">{l.description}</span>}
                              {l.account && <span className="printed">Account: {l.account}</span>}
                            </td>
                            <td className="r num">{l.quantity ?? ""}</td>
                            <td className="r num">{amount(l.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </>
            );
            return r.canEdit ? (
              <EntryEditor
                key={`${r.id}-${entry.updatedAt.getTime()}`}
                row={r}
                categories={lists.accounts.map((a) => a.fullName)}
                suppliers={lists.suppliers.map((x) => x.name)}
                startOpen={r.status.label === "Couldn't read"}
              >
                {details}
              </EntryEditor>
            ) : (
              details
            );
          })()}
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
        {(!acting || user.role === "admin") && <DeleteReceiptButton id={r.id} label={r.supplier ? `the ${r.supplier} receipt` : r.fileName} />}
      </div>
    </>
  );
}
