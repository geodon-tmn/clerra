import Link from "next/link";
import { getDb } from "@/db";
import { DocList } from "@/components/app/DocList";
import { Uploader } from "@/components/app/Uploader";
import { appContext, greeting } from "@/lib/app";
import { listDocuments } from "@/lib/documents";
import { resumeWaiting } from "@/lib/jobs";

export default async function AppHome() {
  const { user, client } = await appContext();
  const paused = client?.status === "paused";
  const settingUp = client?.status === "setting_up";
  void resumeWaiting().catch(() => {});
  const docs = client ? await listDocuments(await getDb(), user, client.id, 200) : [];
  const checking = docs.filter((d) => d.status === "checking" || d.status === "reading" || d.status === "received").length;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(4, 0, 0, 0); // midnight in Barbados
  const thisMonth = docs.filter((d) => d.createdAt >= monthStart).length;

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
            <div className="sub">Receipts, supplier bills and invoices. Send as many as you like.</div>
          </div>
          <Uploader disabled={paused || settingUp} />
        </section>

        <div className="stats">
          <div className="stat"><strong>{checking}</strong><span className="muted small">Being checked</span></div>
          <div className="stat"><strong>0</strong><span className="muted small">Ready to approve</span></div>
          <div className="stat"><strong>0</strong><span className="muted small">Questions for you</span></div>
        </div>

        <section className="card app-month" aria-labelledby="recent-h">
          <div className="row-between">
            <h2 id="recent-h" style={{ margin: 0 }}>Recent</h2>
            {docs.length > 0 && <Link href="/app/receipts" className="small">See all {docs.length}</Link>}
          </div>
          {docs.length === 0 ? (
            <p className="empty" style={{ margin: 0 }}>Nothing sent yet. Your receipts show here once you send them.</p>
          ) : (
            <DocList docs={docs.slice(0, 5)} />
          )}
          {thisMonth > 0 && <p className="muted small" style={{ margin: 0 }}>{thisMonth} sent this month.</p>}
        </section>
      </div>
    </>
  );
}
