import { appContext } from "@/lib/app";
import { PLANS } from "@/lib/clients";

const BOOKS: Record<string, string> = { qbo: "QuickBooks Online", qbd: "QuickBooks Desktop", zoho: "Zoho Books", csv: "CSV", xlsx: "Excel" };

/** The person, their business, plan, and how to get help. */
export default async function Settings() {
  const { user, client } = await appContext();
  const managed = client?.managedReview;
  const plan = client?.plan ? PLANS[client.plan] : null;
  const wa = process.env.WHATSAPP_NUMBER?.replace(/\D/g, "");
  const support = process.env.SUPPORT_EMAIL?.trim();
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Settings</h1></div></header>
      <div className="home-grid even">
        <section className="card" aria-labelledby="you-h">
          <h2 id="you-h" className="card-title">You</h2>
          <dl className="facts">
            <div><dt>Name</dt><dd>{user.name}</dd></div>
            <div><dt>Email</dt><dd style={{ wordBreak: "break-all" }}>{user.email}</dd></div>
            <div><dt>Role</dt><dd>{user.role === "owner" ? "Owner" : "Staff"}</dd></div>
          </dl>
          <form action="/signout" method="post"><button type="submit" className="btn">Sign out</button></form>
        </section>
        <section className="card" aria-labelledby="biz-h">
          <h2 id="biz-h" className="card-title">Business</h2>
          <dl className="facts">
            <div><dt>Business</dt><dd>{client?.name}</dd></div>
            <div><dt>Books</dt><dd>{BOOKS[client?.booksType ?? "qbo"]}</dd></div>
            <div><dt>Currency</dt><dd>{client?.currency}</dd></div>
            <div><dt>VAT registered</dt><dd>{client?.vatRegistered ? "Yes" : "No"}</dd></div>
            <div><dt>Outsourced review</dt><dd>{managed ? "On: Clerra fixes what needs attention" : "Off"}</dd></div>
          </dl>
        </section>
        <section className="card" id="plan" aria-labelledby="plan-h">
          <h2 id="plan-h" className="card-title">Plan</h2>
          <p style={{ margin: 0 }}>{plan ? `${plan.name}: up to ${plan.documents} documents a month.` : "Your plan hasn't been set yet."}</p>
          <p className="muted small" style={{ margin: 0 }}>To change your plan, contact Clerra.</p>
        </section>
        <section className="card" id="learned" aria-labelledby="learned-h">
          <h2 id="learned-h" className="card-title">What Clerra has learned</h2>
          <p style={{ margin: 0 }}>Your corrections, trusted suppliers, and each supplier’s date order and usual account. Used for your business only.</p>
          <div className="editor-actions"><a className="btn" href="/app/settings/learned">See what’s learned</a></div>
        </section>
        <section className="card" id="help" aria-labelledby="help-h">
          <h2 id="help-h" className="card-title">Help &amp; support</h2>
          <p style={{ margin: 0 }}>Questions about a document or your account? Get in touch.</p>
          <div className="editor-actions">
            {wa && <a className="btn btn-primary" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp Clerra</a>}
            {support && <a className="btn" href={`mailto:${support}`}>Email {support}</a>}
            {!wa && !support && <span className="muted small">Contact details will appear here.</span>}
          </div>
        </section>
      </div>
    </>
  );
}
