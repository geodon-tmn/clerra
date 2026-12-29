import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { Notices } from "@/components/BusinessForm";
import { amount, dayLabel } from "@/components/app/entries";
import { requireUser } from "@/lib/auth";
import { getClient } from "@/lib/clients";
import { getDocument, listExtractions } from "@/lib/documents";
import type { Extraction } from "@/lib/extract/schema";
import { erase, remove, restore, retry } from "../actions";

/** One document for Clerra staff: the original, what the model read, flags and every run (EXT-05). */
export default async function AdminDocument({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await requireUser(["admin", "reviewer"]);
  const { id } = await params;
  const { ok, error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const doc = await getDocument(db, user, id);
  if (!doc) notFound();
  const [client, runs] = await Promise.all([getClient(db, user, doc.clientId), listExtractions(db, user, id)]);
  const latest = runs.find((r) => r.result) ?? runs[0];
  const e = latest?.result as Extraction | null | undefined;
  const isImage = doc.mimeType.startsWith("image/");

  return (
    <>
      <Link href={`/admin/businesses/${doc.clientId}/documents`} className="small">← {client?.name} documents</Link>
      <div className="row-between">
        <h1 className="display" style={{ margin: 0, fontSize: 26, wordBreak: "break-word" }}>{doc.supplierName ?? doc.fileName}</h1>
        {(doc.status === "failed" || doc.status === "checking") && (
          <form action={retry.bind(null, doc.id)}><button type="submit" className="btn">Read again</button></form>
        )}
        {user.role === "admin" && !doc.deletedAt && (
          <form action={remove.bind(null, doc.id)}><button type="submit" className="btn btn-danger-quiet">Delete</button></form>
        )}
      </div>
      <Notices ok={ok} error={error ?? (doc.status === "failed" ? doc.error ?? "Reading failed." : undefined)} />
      {doc.deletedAt && (
        <div className="notice notice-warn row-between" role="status">
          <span>
            Deleted{doc.deletedBy === user.id ? " by you" : ""} on {doc.deletedAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" })}. Hidden from them and left out of exports; the original is kept.
          </span>
          {user.role === "admin" && <form action={restore.bind(null, doc.id)}><button type="submit" className="btn">Restore</button></form>}
        </div>
      )}
      {doc.deletedAt && user.role === "admin" && (
        <details className="card danger-zone">
          <summary>Erase permanently</summary>
          <form action={erase.bind(null, doc.id, doc.clientId)} className="form" style={{ marginTop: 12 }}>
            <p className="muted small" style={{ margin: 0 }}>Only when the business asks for it to be erased. The original file, its previews, every reading and the entry are removed for good, and can&rsquo;t be restored. The audit log keeps only that it was erased, by you, and why.</p>
            <label>
              <span>Why it&rsquo;s being erased</span>
              <input name="reason" required placeholder="e.g. Owner asked by email on 29 Dec" autoComplete="off" />
            </label>
            <button type="submit" className="btn btn-danger">Erase this document</button>
          </form>
        </details>
      )}
      <div className="doc-detail">
        <section className="card doc-view" aria-label="Original">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/documents/${doc.id}/preview?w=1400`} alt={`Original: ${doc.fileName}`} />
          ) : doc.mimeType === "application/pdf" ? (
            <object data={`/api/documents/${doc.id}/file`} type="application/pdf" aria-label={doc.fileName} />
          ) : (
            <div className="empty">Spreadsheet: {doc.fileName}</div>
          )}
          <a className="btn" href={`/api/documents/${doc.id}/file?download`}>Download original</a>
          <p className="muted small" style={{ margin: 0, wordBreak: "break-all" }}>{doc.fileName} · {(doc.sizeBytes / 1024).toFixed(0)} KB · SHA-256 {doc.sha256.slice(0, 16)}…</p>
        </section>

        <div className="stack">
          {doc.flags.length > 0 && (
            <section className="card stack-sm" aria-labelledby="flags-h">
              <h2 id="flags-h" style={{ margin: 0 }}>Flags ({doc.flags.length})</h2>
              <ul className="list">
                {doc.flags.map((f, i) => (
                  <li key={i}><span className="badge badge-warn">{f.code}</span> {f.message}</li>
                ))}
              </ul>
              {doc.duplicateOf && <Link href={`/admin/documents/${doc.duplicateOf}`}>Open the earlier document</Link>}
            </section>
          )}
          {e ? (
            <section className="card stack-sm" aria-labelledby="read-h">
              <h2 id="read-h" style={{ margin: 0 }}>What was read</h2>
              <dl className="facts">
                <div><dt>Supplier</dt><dd>{e.supplier.value ?? "–"}</dd></div>
                <div><dt>Date</dt><dd>{dayLabel(e.date.value) ?? "–"}</dd></div>
                <div><dt>Bill number</dt><dd>{e.bill_no.value ?? "–"}</dd></div>
                <div><dt>Subtotal</dt><dd className="num">{e.subtotal.value?.toFixed(2) ?? "–"}</dd></div>
                <div><dt>VAT</dt><dd className="num">{e.vat.value?.toFixed(2) ?? "–"}</dd></div>
                <div><dt>Total</dt><dd className="num">{doc.total === null ? "–" : `${doc.currency ?? "BBD"} ${amount(Number(doc.total))}`}</dd></div>
                <div><dt>Paid or unpaid</dt><dd>{e.payment_status.value ?? "–"}</dd></div>
              </dl>
              {e.lines.length > 0 && (
                <div className="table-wrap">
                  <table className="data">
                    <thead><tr><th scope="col">Item</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Amount</th><th scope="col">Tax</th></tr></thead>
                    <tbody>
                      {e.lines.map((l, i) => (
                        <tr key={i}><td>{l.description}</td><td className="r num">{l.quantity ?? ""}</td><td className="r num">{l.amount?.toFixed(2) ?? ""}</td><td>{l.tax_code ?? ""}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {e.notes && <p className="muted small" style={{ margin: 0 }}>Note from the model: {e.notes}</p>}
              <p className="muted small" style={{ margin: 0 }}>This entry already shows in the business&rsquo;s receipts table. Correcting entries comes with the review console.</p>
            </section>
          ) : (
            <section className="card"><p className="muted" style={{ margin: 0 }}>{doc.status === "failed" ? "Nothing usable was read." : "Not read yet."}</p></section>
          )}
          {runs.length > 0 && (
            <section className="card stack-sm" aria-labelledby="runs-h">
              <h2 id="runs-h" style={{ margin: 0 }}>Model runs ({runs.length})</h2>
              {runs.map((r) => (
                <details key={r.id}>
                  <summary className="small">
                    {r.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" })} · {r.model} · prompt {r.promptVersion} · {(r.ms / 1000).toFixed(1)}s · {r.inputTokens + r.outputTokens} tokens{r.costUsd ? ` · US$${Number(r.costUsd).toFixed(4)}` : ""}{r.error ? " · error" : ""}
                  </summary>
                  <pre className="raw">{r.error ? `${r.error}\n\n` : ""}{(r.raw as string[]).join("\n\n---\n\n")}</pre>
                </details>
              ))}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
