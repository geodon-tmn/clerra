import Link from "next/link";
import { EntriesTable } from "@/components/app/EntriesTable";
import { toRow } from "@/components/app/entries";
import { needsAttention, type EntryRow } from "@/components/app/format";
import { PeriodPicker } from "@/components/app/PeriodPicker";
import { appContext, clientEntries } from "@/lib/app";
import { inPeriod, periodQuery, pickPeriod, yearOptions } from "@/lib/months";

/** Every document the business has sent, with what was read and the receipt attached (POR-04, POR-07). */
/** Documents sent to the browser at a time (NFR-01). */
const PAGE = 50;

const hit = (r: EntryRow, q: string) => [r.supplier, r.billNo, r.fileName, r.total?.toFixed(2), r.category, ...Object.values(r.custom)].some((v) => v && String(v).toLowerCase().includes(q));

export default async function Documents({ searchParams }: { searchParams: Promise<{ month?: string; year?: string; q?: string; deleted?: string; show?: string }> }) {
  const { client, acting } = await appContext();
  const sp = await searchParams;
  const period = pickPeriod(sp, "all");
  const q = sp.q?.trim() || undefined;
  const all = client ? (await clientEntries()).map(toRow) : [];
  const rows = all.filter((r) => inPeriod(r.month, period) && (!q || hit(r, q.toLowerCase())));
  const attention = rows.filter(needsAttention).length;
  const show = Math.max(PAGE, Math.min(5000, Number(sp.show) || PAGE));
  const more = `/app/documents?${periodQuery(period)}${q ? `&q=${encodeURIComponent(q)}` : ""}&show=${show + PAGE}`;

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Documents</h1>
          <p className="page-sub">Everything you&rsquo;ve sent, with what we read from each. What needs your attention is in red.</p>
        </div>
        <PeriodPicker years={yearOptions(all.map((r) => r.month))} year={period.year} month={period.month} />
      </header>
      {sp.deleted && <div className="notice notice-ok" role="status">Document deleted.</div>}
      {attention > 0 && (
        <div className="notice notice-error" role="status">
          {attention} {attention === 1 ? "document needs" : "documents need"} your attention. <Link href="/app/attention">Review {attention === 1 ? "it" : "them"}</Link>
        </div>
      )}
      <section className="card card-flush" aria-label="Documents">
        <form className="table-tools" role="search">
          <input type="hidden" name="year" value={String(period.year)} />
          {period.year !== "all" && <input type="hidden" name="month" value={String(period.month)} />}
          <label className="search-box">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <span className="sr-only">Search</span>
            <input name="q" type="search" placeholder="Search supplier, bill number or amount" defaultValue={q ?? ""} />
          </label>
          {q && <Link href={`/app/documents?${periodQuery(period)}`} className="btn btn-quiet">Clear</Link>}
          {rows.length > 0 && !acting && <span className="muted small tools-hint">Tick documents to delete several at once.</span>}
        </form>
        {all.length === 0 ? (
          <p className="empty" style={{ margin: 0 }}>Nothing yet. Use Upload documents to send your first receipts and bills.</p>
        ) : rows.length === 0 ? (
          <p className="empty" style={{ margin: 0 }}>No documents match. <Link href="/app/documents">Show all</Link></p>
        ) : (
          <>
            <EntriesTable rows={rows.slice(0, show)} selectable={!acting} />
            {rows.length > show && (
              <div className="show-more">
                <span className="muted small">Showing {show} of {rows.length}.</span>
                <Link href={more} className="btn btn-quiet" scroll={false}>Show {Math.min(PAGE, rows.length - show)} more</Link>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
