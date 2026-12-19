import Link from "next/link";
import { getDb } from "@/db";
import { EntriesTable } from "@/components/app/EntriesTable";
import { amount, toRow } from "@/components/app/entries";
import { Uploader } from "@/components/app/Uploader";
import { appContext, greeting } from "@/lib/app";
import { listEntries } from "@/lib/documents";
import { resumeWaiting } from "@/lib/jobs";

export default async function AppHome() {
  const { user, client } = await appContext();
  const paused = client?.status === "paused";
  const settingUp = client?.status === "setting_up";
  void resumeWaiting().catch(() => {});
  const rows = client ? (await listEntries(await getDb(), user, client.id)).map(toRow) : [];
  const month = new Date().toLocaleDateString("en-CA", { timeZone: "America/Barbados" }).slice(0, 7);
  const [y, mo] = month.split("-");
  const thisMonth = rows.filter((r) => (r.date ? `${r.date.slice(6)}-${r.date.slice(3, 5)}` === `${y}-${mo}` : false));
  const spent = thisMonth.filter((r) => r.currency === "BBD").reduce((t, r) => t + (r.total ?? 0), 0);
  const attention = rows.filter((r) => r.status.label === "Needs a look" || r.status.label === "Couldn't read").length;

  return (
    <>
      <header className="app-head">
        <div>
          <div className="who">{client?.name}</div>
          <h1 className="display">{greeting()}, {user.name.split(" ")[0]}</h1>
        </div>
      </header>

      {(paused || settingUp) && (
        <div className="notice notice-warn" role="status">
          {paused ? "Your account is paused. Contact Clerra to restart it." : "We're still setting up your account. You'll be able to send receipts once it's ready."}
        </div>
      )}

      <div className="app-home-grid">
        <section className="hero-card" aria-labelledby="upload-h">
          <div>
            <h2 id="upload-h" className="display" style={{ margin: 0, fontSize: 20 }}>Send receipts</h2>
            <div className="sub">Receipts, supplier bills and invoices. Each one is read and added to your receipts.</div>
          </div>
          <Uploader disabled={paused || settingUp} />
        </section>

        <div className="stats">
          <div className="stat"><strong>{thisMonth.length}</strong><span className="muted small">Receipts this month</span></div>
          <div className="stat"><strong className="num">{amount(spent)}</strong><span className="muted small">Spent this month (BBD)</span></div>
          <Link href="/app/review" className="stat stat-link"><strong>{attention}</strong><span className="muted small">{attention === 1 ? "Needs a look" : "Need a look"}</span></Link>
        </div>

        <section className="card app-month card-flush" aria-labelledby="recent-h">
          <div className="row-between card-pad">
            <h2 id="recent-h" style={{ margin: 0 }}>Recent receipts</h2>
            {rows.length > 0 && <Link href="/app/receipts" className="small">See all {rows.length}</Link>}
          </div>
          {rows.length === 0 ? (
            <p className="empty" style={{ margin: 0 }}>Nothing yet. Each receipt you send appears here with what was read from it.</p>
          ) : (
            <EntriesTable rows={rows.slice(0, 5)} showTotals={false} />
          )}
        </section>
      </div>
    </>
  );
}
