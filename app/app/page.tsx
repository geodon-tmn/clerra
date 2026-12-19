import { appContext, greeting } from "@/lib/app";

export default async function AppHome() {
  const { user, client } = await appContext();
  const paused = client?.status === "paused";
  const settingUp = client?.status === "setting_up";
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
        <h2 id="upload-h" className="display" style={{ margin: 0, fontSize: 20 }}>Upload receipts</h2>
        <div className="sub">Photos, PDFs or spreadsheet invoices, as many as you like.</div>
        <div className="pill">Uploading arrives in the next update. WhatsApp follows later.</div>
      </section>

      <div className="stats">
        <div className="stat"><strong>0</strong><span className="muted small">Ready to approve</span></div>
        <div className="stat"><strong>0</strong><span className="muted small">Questions for you</span></div>
      </div>

      <section className="card app-month" aria-labelledby="month-h">
        <h2 id="month-h">This month</h2>
        <p className="empty" style={{ margin: 0 }}>Once you send receipts, your spending by category shows here.</p>
      </section>
      </div>
    </>
  );
}
