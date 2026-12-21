import Link from "next/link";
import { getDb } from "@/db";
import { toRow } from "@/components/app/entries";
import { needsAttention } from "@/components/app/format";
import { EntriesTable } from "@/components/app/EntriesTable";
import { DeleteReceiptButton } from "@/components/app/DeleteReceiptButton";
import { PeriodPicker } from "@/components/app/PeriodPicker";
import { inPeriod, periodLabel, periodQuery, pickPeriod, yearOptions } from "@/lib/months";
import { appContext, clientEntries } from "@/lib/app";
import { listEntries } from "@/lib/documents";

/**
 * Documents that need the business's attention (POR-05): each says what's wrong, in red, with a
 * Review button to fix it or say it looks right.
 */
export default async function Attention({ searchParams }: { searchParams: Promise<{ month?: string; year?: string; view?: string }> }) {
  const sp = await searchParams;
  const period = pickPeriod(sp, "all");
  const asTable = sp.view === "table";
  const { user, client, acting } = await appContext();
  const canDelete = !acting || user.role === "admin";
  const rows = client ? (await clientEntries()).map(toRow) : [];
  const todo = rows.filter((r) => needsAttention(r) && inPeriod(r.month, period));
  const link = (v: string) => `/app/attention?${periodQuery(period)}${v === "table" ? "&view=table" : ""}`;
  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Needs attention</h1>
          <p className="page-sub">Documents we couldn&rsquo;t read fully, or where something doesn&rsquo;t add up. Fix them, or tell us they look right.</p>
        </div>
        <PeriodPicker years={yearOptions(rows.map((r) => r.month))} year={period.year} month={period.month} />
      </header>
      {client?.managedReview && !acting && todo.length > 0 && (
        <div className="notice notice-ok" role="status">Clerra reviews these for you as part of your service. You can still fix any yourself.</div>
      )}
      <div className="row-between">
        <div className="seg" role="tablist" aria-label="Show as">
          <Link href={link("list")} role="tab" aria-selected={!asTable} className={!asTable ? "on" : undefined}>List</Link>
          <Link href={link("table")} role="tab" aria-selected={asTable} className={asTable ? "on" : undefined}>Full table</Link>
        </div>
        <span className="muted small">{todo.length} {todo.length === 1 ? "document" : "documents"}{period.year === "all" ? "" : ` in ${periodLabel(period)}`}</span>
      </div>
      {todo.length > 0 && asTable ? (
        <section className="card card-flush" aria-label="Documents that need attention"><EntriesTable rows={todo} selectable={canDelete} /></section>
      ) : todo.length === 0 ? (
        <div className="card empty">
          {period.year === "all" ? "All clear. Nothing needs your attention." : `Nothing needs attention in ${periodLabel(period)}.`}{rows.length > 0 && <> <Link href="/app/documents">See all documents</Link></>}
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
                <span className="attn-actions">
                  <Link href={`/app/documents/${r.id}`} className="btn btn-outline">{r.status.label === "Couldn't read" ? "Fill in" : "Review"} <span aria-hidden="true">→</span></Link>
                  {canDelete && <DeleteReceiptButton id={r.id} label={r.supplier ? `the ${r.supplier} document` : r.fileName} inList notReceipt={r.notReceipt} />}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
