import { Suspense } from "react";
import { NavProgress } from "@/components/app/NavProgress";
import { ProcessingWatcher } from "@/components/app/ProcessingWatcher";
import Link from "next/link";
import { getDb } from "@/db";
import { Logo } from "@/components/Logo";
import { ICONS, PhoneNav, SideNav } from "@/components/app/Nav";
import { UploadButton } from "@/components/app/UploadButton";
import { appContext, clientEntries } from "@/lib/app";
import { PLANS } from "@/lib/clients";
import { entryStatus, listEntries } from "@/lib/documents";

export const dynamic = "force-dynamic";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/**
 * Customer app shell (POR-01). Wider screens: a sidebar and a top bar with search, alerts and
 * Upload documents. Phones: a compact top bar and bottom tabs.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, client, acting } = await appContext();
  const entries = client ? (await clientEntries()) : [];
  const attention = entries.filter((e) => ["Needs attention", "Couldn't read"].includes(entryStatus(e).label)).length;
  // Documents sent in the last couple of hours that are still being read, to update by themselves.
  const since = Date.now() - 2 * 3600_000;
  const reading = entries.filter((e) => (e.status === "received" || e.status === "reading") && e.createdAt.getTime() > since).map((e) => e.id).slice(0, 50);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(4, 0, 0, 0); // midnight in Barbados
  if (monthStart > new Date()) monthStart.setUTCMonth(monthStart.getUTCMonth() - 1);
  const used = entries.filter((e) => e.createdAt >= monthStart).length;
  const plan = client?.plan ? PLANS[client.plan] : null;
  const inactive = client?.status !== "active";

  return (
    <div className="shell">
      <Suspense fallback={null}><NavProgress /></Suspense>
      <ProcessingWatcher ids={reading} clientId={acting ? client?.id : undefined} />
      <aside className="side" aria-label="Clerra">
        <Link href="/app" className="side-logo" aria-label="Clerra home"><Logo /></Link>
        <SideNav attention={attention} />
        <div className="side-foot">
          {plan ? (
            <div className="plan-card">
              <strong>{plan.name} plan</strong>
              <span className="muted small">{used} of {plan.documents} documents this month</span>
              <div className="plan-bar" role="progressbar" aria-valuemin={0} aria-valuemax={plan.documents} aria-valuenow={used} aria-label="Documents used this month">
                <span style={{ width: `${Math.min(100, (used / plan.documents) * 100)}%` }} className={used > plan.documents ? "over" : undefined} />
              </div>
              <Link href="/app/settings#plan" className="small">Manage plan</Link>
            </div>
          ) : (
            <div className="plan-card"><span className="muted small">{used} documents this month</span></div>
          )}
          <Link href="/app/settings#help" className="side-help">{ICONS.help}<span>Help &amp; support</span></Link>
        </div>
      </aside>

      <div className="main-col">
        {acting && (
          <div className="acting-bar" role="status">
            <span><strong>Outsourced review:</strong> you&rsquo;re working in {client?.name}&rsquo;s app as Clerra. Your changes are logged under your name.</span>
            <form action="/app/stop-acting" method="post"><button type="submit" className="btn btn-quiet">Back to admin</button></form>
          </div>
        )}
        <header className="topbar">
          <Link href="/app" className="topbar-logo" aria-label="Clerra home"><Logo /></Link>
          <span className="biz-pill" title={client?.name}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 10h16l-1-5H5zM5 10v9h14v-9M9 19v-5h6v5" /></svg>
            <span>{client?.name}</span>
          </span>
          <form action="/app/documents" className="top-search" role="search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input name="q" type="search" placeholder="Search documents" aria-label="Search documents" />
          </form>
          <Link href="/app/attention" className="bell" aria-label={attention ? `${attention} documents need attention` : "No alerts"}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9M10 20a2 2 0 0 0 4 0" /></svg>
            {attention > 0 && <span className="dot" />}
          </Link>
          <Link href="/app/settings" className="avatar" aria-label={`${user.name}: settings`}>{initials(user.name)}</Link>
          {(!acting || user.role === "admin") && <UploadButton disabled={inactive} clientId={acting ? client?.id : undefined} forName={acting ? client?.name : undefined} />}
        </header>
        <main className="app-main">{children}</main>
      </div>
      <PhoneNav attention={attention} />
    </div>
  );
}
