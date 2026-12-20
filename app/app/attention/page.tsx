import Link from "next/link";
import { getDb } from "@/db";
import { toRow } from "@/components/app/entries";
import { needsAttention } from "@/components/app/format";
import { appContext } from "@/lib/app";
import { listEntries } from "@/lib/documents";

/**
 * Documents that need the business's attention (POR-05): each says what's wrong, in red, with a
 * Review button to fix it or say it looks right.
 */
export default async function Attention() {
  const { user, client, acting } = await appContext();
  const rows = client ? (await listEntries(await getDb(), user, client.id)).map(toRow) : [];
  const todo = rows.filter(needsAttention);
  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Needs attention</h1>
          <p className="page-sub">Documents we couldn&rsquo;t read fully, or where something doesn&rsquo;t add up. Fix them, or tell us they look right.</p>
        </div>
      </header>
      {client?.managedReview && !acting && todo.length > 0 && (
        <div className="notice notice-ok" role="status">Clerra reviews these for you as part of your service. You can still fix any yourself.</div>
      )}
      {todo.length === 0 ? (
        <div className="card empty">
          All clear. Nothing needs your attention.{rows.length > 0 && <> <Link href="/app/documents">See all documents</Link></>}
        </div>
      ) : (
        <section className="card attn-card" aria-label="Documents that need attention">
          <ul className="attn-list">
            {todo.map((r) => (
              <li key={r.id}>
                {r.isImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="attn-thumb" src={`/api/documents/${r.id}/preview?w=180`} alt="" loading="lazy" />
                ) : (
                  <span className="attn-thumb attach-kind">{r.fileKind}</span>
                )}
                <span className="attn-text">
                  <strong>{r.supplier ?? r.fileName}</strong>
                  <span className="muted small">{[r.date, r.billNo && `No. ${r.billNo}`, r.total !== null && `${r.currency} ${r.total.toFixed(2)}`].filter(Boolean).join(" · ") || `Sent ${r.sent}`}</span>
                  {r.status.reasons.map((t) => <span key={t} className="attn">{t}</span>)}
                </span>
                <Link href={`/app/documents/${r.id}`} className="btn btn-outline">{r.status.label === "Couldn't read" ? "Fill in" : "Review"} <span aria-hidden="true">→</span></Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
