import Link from "next/link";
import { getDb } from "@/db";
import { toRow } from "@/components/app/entries";
import { Source, StatusPill } from "@/components/app/EntriesTable";
import { amount, billDate, needsAttention, shortDay } from "@/components/app/format";
import { PeriodPicker } from "@/components/app/PeriodPicker";
import { Uploader } from "@/components/app/Uploader";
import { appContext, clientEntries, greeting } from "@/lib/app";
import { listEntries } from "@/lib/documents";
import { resumeWaiting } from "@/lib/jobs";
import { inPeriod, periodLabel, periodQuery, pickPeriod, yearOptions } from "@/lib/months";

const I = {
  received: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6" />,
  processing: <path d="M20 11a8 8 0 0 0-14.9-3M4 5v3h3M4 13a8 8 0 0 0 14.9 3M20 19v-3h-3" />,
  attention: <path d="M12 3l9.5 17h-19zM12 10v4M12 17v.5" />,
  ready: <path d="M12 16V5M7 10l5-5 5 5M4 19h16" />,
};
const Stat = ({ icon, label, value, tone, href }: { icon: React.ReactNode; label: string; value: number; tone?: "warn"; href?: string }) => {
  const body = (
    <>
      <span className={`stat-icon${tone ? " " + tone : ""}`}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
      </span>
      <span><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong></span>
    </>
  );
  return href ? <Link href={href} className="stat-card">{body}</Link> : <div className="stat-card">{body}</div>;
};

/** Home: what needs attention, what's ready, adding documents, and the latest ones (POR-01). */
export default async function AppHome({ searchParams }: { searchParams: Promise<{ month?: string; year?: string }> }) {
  const { user, client, acting } = await appContext();
  void resumeWaiting().catch(() => {});
  const period = pickPeriod(await searchParams);
  const rows = client ? (await clientEntries()).map(toRow) : [];
  const inMonth = rows.filter((r) => inPeriod(r.month, period));
  const processing = rows.filter((r) => r.status.label === "Processing").length;
  const attention = rows.filter(needsAttention);
  const ready = rows.filter((r) => r.status.label === "Ready").length;
  const inactive = client?.status !== "active";
  const first = user.name.split(" ")[0];

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">{acting ? client?.name : `${greeting()}, ${first}.`}</h1>
          <p className="page-sub">
            {attention.length ? `${attention.length} ${attention.length === 1 ? "document needs" : "documents need"} your attention.` : "Nothing needs your attention."}{" "}
            {ready} {ready === 1 ? "is" : "are"} ready to export.
          </p>
        </div>
        <PeriodPicker years={yearOptions(rows.map((r) => r.month))} year={period.year} month={period.month} />
      </header>

      {inactive && (
        <div className="notice notice-warn" role="status">
          {client?.status === "paused" ? "Your account is paused. Contact Clerra to restart it." : "We're still setting up your account. You'll be able to send documents once it's ready."}
        </div>
      )}

      <div className="stat-grid">
        <Stat icon={I.received} label={`Received in ${periodLabel(period)}`.replace("in all time", "(all time)")} value={inMonth.length} href={`/app/documents?${periodQuery(period)}`} />
        <Stat icon={I.processing} label="Processing" value={processing} />
        <Stat icon={I.attention} label="Needs attention" value={attention.length} tone="warn" href="/app/attention" />
        <Stat icon={I.ready} label="Ready to export" value={ready} href="/app/statement" />
      </div>

      <div className={acting ? "" : "home-grid"}>
        <section className="card attn-card" aria-labelledby="attn-h">
          <h2 id="attn-h" className="card-title">
            <span className="attn-icon" aria-hidden="true">!</span> Needs your attention
          </h2>
          {attention.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>All clear. Every document has been read and adds up.</p>
          ) : (
            <ul className="attn-list">
              {attention.slice(0, 5).map((r) => (
                <li key={r.id}>
                  {r.isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="attn-thumb" src={`/api/documents/${r.id}/preview?w=180`} alt="" loading="lazy" />
                  ) : (
                    <span className="attn-thumb attach-kind">{r.fileKind}</span>
                  )}
                  <span className="attn-text">
                    <strong>{r.supplier ?? r.fileName}</strong>
                    <span className="attn">{r.status.reasons.length > 1 ? `${r.status.reasons[0]} (+${r.status.reasons.length - 1} more)` : r.status.reasons[0]}</span>
                  </span>
                  <Link href={`/app/documents/${r.id}`} className="btn btn-outline">Review <span aria-hidden="true">→</span></Link>
                </li>
              ))}
            </ul>
          )}
          {attention.length > 5 && <Link href="/app/attention" className="small">See all {attention.length}</Link>}
        </section>

        {!acting && <section className="card add-card" aria-labelledby="add-h">
          <h2 id="add-h" className="card-title">Add documents</h2>
          {inactive ? <p className="muted" style={{ margin: 0 }}>You&rsquo;ll be able to send documents once your account is active.</p> : <Uploader light />}
        </section>}
      </div>

      <section className="card card-flush" aria-labelledby="recent-h">
        <div className="row-between card-pad">
          <h2 id="recent-h" className="card-title" style={{ margin: 0 }}>Recent documents</h2>
          {rows.length > 0 && <Link href="/app/documents" className="small">View all <span aria-hidden="true">→</span></Link>}
        </div>
        {rows.length === 0 ? (
          <p className="empty" style={{ margin: 0 }}>Nothing yet. Each document you send appears here.</p>
        ) : (
          <div className="table-scroll">
            <table className="recent-table">
              <thead><tr><th scope="col">Supplier</th><th scope="col">Date</th><th scope="col" className="r">Amount (BBD)</th><th scope="col" className="hide-phone">Source</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {[...rows].sort((a, b) => b.sentAt.localeCompare(a.sentAt)).slice(0, 6).map((r) => (
                  <tr key={r.id} className={r.status.tone === "error" ? "row-attn" : undefined}>
                    <td><Link href={`/app/documents/${r.id}`} className="strong">{r.supplier ?? r.fileName}</Link></td>
                    <td className="nowrap">{r.status.label === "Processing" ? <span className="muted">Sent {r.sent}</span> : shortDay(billDate(r)) ?? <span className="attn missing">Missing</span>}</td>
                    <td className="r num">{r.total === null ? (r.status.label === "Processing" ? "" : <span className="attn missing">Missing</span>) : <span className={r.flagFields.includes("total") ? "attn" : undefined}>${amount(r.total)}</span>}</td>
                    <td className="hide-phone"><Source source={r.source} /></td>
                    <td><StatusPill r={r} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
