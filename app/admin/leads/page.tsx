import Link from "next/link";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { BOOKS_OPTIONS, labelFor, listLeads, VOLUME_OPTIONS } from "@/lib/leads";
import { changeLeadStatus } from "./actions";

const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: "New", cls: "badge-warn" },
  contacted: { label: "Contacted", cls: "" },
  enrolled: { label: "Enrolled", cls: "" },
  closed: { label: "Closed", cls: "badge-muted" },
};

const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" });

/** Sign-up requests from the website (ADM-03). */
export default async function Leads() {
  const user = await requireUser(["admin"]);
  const rows = await listLeads(await getDb(), user);
  const open = rows.filter((r) => r.status === "new" || r.status === "contacted");
  return (
    <>
      <h1 className="display" style={{ margin: 0 }}>Sign-ups</h1>
      <p className="muted" style={{ margin: 0 }}>Requests from the website&rsquo;s sign-up form. Contact them, then enrol the business from here.</p>
      {rows.length === 0 ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>No sign-up requests yet.</p></div>
      ) : (
        <div className="cards">
          {rows.map((l) => (
            <article key={l.id} className="card stack" aria-label={l.businessName}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "baseline" }}>
                <h2 style={{ margin: 0 }}>{l.businessName}</h2>
                <span className={`badge ${STATUS[l.status].cls}`}>{STATUS[l.status].label}</span>
              </div>
              <div className="small muted">{l.contactName} · {when(l.createdAt)}</div>
              <div className="small">
                <a href={`mailto:${l.email}`}>{l.email}</a>
                {l.whatsappNumber && (
                  <> · <a href={`https://wa.me/${l.whatsappNumber.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp {l.whatsappNumber}</a></>
                )}
              </div>
              <div className="small">{labelFor(BOOKS_OPTIONS, l.booksUsed)} · {labelFor(VOLUME_OPTIONS, l.receiptsPerMonth)} receipts a month</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {l.status === "enrolled" && l.clientId ? (
                  <Link href={`/admin/businesses/${l.clientId}`} className="btn">Open business</Link>
                ) : (
                  open.includes(l) && <Link href={`/admin/businesses/new?lead=${l.id}`} className="btn btn-primary">Enrol this business</Link>
                )}
                {l.status === "new" && (
                  <form action={changeLeadStatus.bind(null, l.id)}><input type="hidden" name="status" value="contacted" /><button type="submit" className="btn">Mark contacted</button></form>
                )}
                {(l.status === "new" || l.status === "contacted") && (
                  <form action={changeLeadStatus.bind(null, l.id)}><input type="hidden" name="status" value="closed" /><button type="submit" className="btn btn-quiet">Close</button></form>
                )}
                {l.status === "closed" && (
                  <form action={changeLeadStatus.bind(null, l.id)}><input type="hidden" name="status" value="new" /><button type="submit" className="btn btn-quiet">Reopen</button></form>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
