import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { dayLabel, money } from "@/components/app/DocList";
import { appContext } from "@/lib/app";
import { getDocument, STATUS_WORDS } from "@/lib/documents";

const STATUS_TEXT: Record<string, string> = {
  received: "We've got it. It will be read in a moment.",
  reading: "We're reading it now.",
  checking: "We've read it. Our team is checking every line before it goes into your next export.",
  failed: "We couldn't read this one automatically. Our team will look at it, and ask you if anything's unclear.",
};

/** One document: the original and where it's up to (POR-07). */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await appContext();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const doc = await getDocument(await getDb(), user, id);
  if (!doc) notFound();
  const s = STATUS_WORDS[doc.status];
  const isImage = doc.mimeType.startsWith("image/");
  const isPdf = doc.mimeType === "application/pdf";
  const sent = doc.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" });

  return (
    <>
      <Link href="/app/receipts" className="small">← Receipts</Link>
      <header className="app-head">
        <h1 className="display" style={{ wordBreak: "break-word" }}>{doc.supplierName ?? doc.fileName}</h1>
      </header>
      <div className="doc-detail">
        <section className="card doc-view" aria-label="Original document">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/documents/${doc.id}/preview?w=1200`} alt={`Original: ${doc.fileName}`} />
          ) : isPdf ? (
            <object data={`/api/documents/${doc.id}/file`} type="application/pdf" aria-label={doc.fileName}>
              <p className="muted">This PDF can&rsquo;t be shown here. <a href={`/api/documents/${doc.id}/file`}>Open it</a>.</p>
            </object>
          ) : (
            <div className="empty">Spreadsheet invoice: {doc.fileName}</div>
          )}
          <a className="btn" href={`/api/documents/${doc.id}/file?download`}>Download the original</a>
        </section>

        <section className="card stack" aria-labelledby="status-h">
          <div className="row-between">
            <h2 id="status-h" style={{ margin: 0 }}>Status</h2>
            <span className={`badge badge-${s.tone}`}>{s.label}</span>
          </div>
          <p style={{ margin: 0 }}>{STATUS_TEXT[doc.status]}</p>
          {doc.duplicateOf && (
            <div className="notice notice-warn">
              This looks like a document you sent before. We&rsquo;ll check, so it isn&rsquo;t counted twice.{" "}
              <Link href={`/app/receipts/${doc.duplicateOf}`}>See the earlier one</Link>
            </div>
          )}
          {doc.status === "checking" && (
            <>
              <h3 style={{ margin: 0 }}>What we read</h3>
              <dl className="facts">
                <div><dt>Supplier</dt><dd>{doc.supplierName ?? "Not found"}</dd></div>
                <div><dt>Date</dt><dd>{dayLabel(doc.docDate) ?? "Not found"}</dd></div>
                <div><dt>Bill number</dt><dd>{doc.billNo ?? "None printed"}</dd></div>
                <div><dt>Total</dt><dd className="num">{money(doc) ?? "Not found"}</dd></div>
              </dl>
              <p className="muted small" style={{ margin: 0 }}>Our team checks these and every line before anything is exported.</p>
            </>
          )}
          <dl className="facts">
            <div><dt>File</dt><dd style={{ wordBreak: "break-all" }}>{doc.fileName}</dd></div>
            <div><dt>Sent</dt><dd>{sent}</dd></div>
          </dl>
        </section>
      </div>
    </>
  );
}
