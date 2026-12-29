import Link from "next/link";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { listClients } from "@/lib/clients";

const STATUS: Record<string, { label: string; cls: string }> = {
  setting_up: { label: "Setting up", cls: "badge badge-warn" },
  active: { label: "Active", cls: "badge" },
  paused: { label: "Paused", cls: "badge badge-muted" },
};
const BOOKS: Record<string, string> = { qbo: "QuickBooks Online", qbd: "QuickBooks Desktop", zoho: "Zoho Books", csv: "CSV", xlsx: "Excel" };

/** Business list with status and counts (ADM-06). */
export default async function Businesses({ searchParams }: { searchParams: Promise<{ deleted?: string; erased?: string }> }) {
  const user = await requireUser(["admin", "reviewer"]);
  const list = await listClients(await getDb(), user);
  const { deleted, erased } = await searchParams;
  return (
    <>
      <div className="row-between">
        <h1 className="display" style={{ margin: 0, fontSize: 28 }}>Businesses</h1>
        {user.role === "admin" && <Link href="/admin/businesses/new" className="btn btn-primary">Enrol a business</Link>}
      </div>
      {deleted && <div className="notice notice-ok" role="status">Business deleted.</div>}
      {erased !== undefined && <div className="notice notice-ok" role="status">Business erased permanently, with its {erased} {erased === "1" ? "document" : "documents"}, people and lists.</div>}
      {list.length === 0 ? (
        <div className="card empty">
          <p style={{ margin: "0 0 12px" }}>No businesses yet.</p>
          {user.role === "admin" && <Link href="/admin/businesses/new" className="btn btn-primary">Enrol the first business</Link>}
        </div>
      ) : (
        <div className="card">
          <ul className="list">
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/businesses/${c.id}`} className="item">
                  <div className="row-between">
                    <strong>{c.name}</strong>
                    <span style={{ display: "inline-flex", gap: 6 }}>
                      {c.managedReview && <span className="badge badge-info">Outsourced review</span>}
                      <span className={STATUS[c.status].cls}>{STATUS[c.status].label}</span>
                    </span>
                  </div>
                  <div className="muted small" style={{ marginTop: 4 }}>
                    {BOOKS[c.booksType]} · {c.people} {c.people === 1 ? "person" : "people"} · {c.suppliers} suppliers · {c.accounts} accounts · {c.taxCodes} tax codes
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
