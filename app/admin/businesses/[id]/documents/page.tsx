import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { amount, dayLabel } from "@/components/app/entries";
import { requireUser } from "@/lib/auth";
import { getClient } from "@/lib/clients";
import { listDocuments } from "@/lib/documents";
import { queueSize, resumeWaiting } from "@/lib/jobs";
import { Uploader } from "@/components/app/Uploader";

const STATUS: Record<string, { label: string; cls: string }> = {
  received: { label: "Waiting", cls: "badge-muted" },
  reading: { label: "Reading", cls: "badge-muted" },
  checking: { label: "Read", cls: "badge-ok" },
  failed: { label: "Failed", cls: "badge-error" },
};

/** A business's documents for Clerra staff: status, what was read, flags. */
export default async function BusinessDocuments({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["admin", "reviewer"]);
  const { id } = await params;
  const db = await getDb();
  const client = await getClient(db, user, id).catch(() => null);
  if (!client) notFound();
  await resumeWaiting();
  const docs = await listDocuments(db, user, id, 500);
  const q = queueSize();
  return (
    <>
      <Link href={`/admin/businesses/${id}`} className="small">← {client.name}</Link>
      <div className="row-between">
        <h1 className="display" style={{ margin: 0, fontSize: 28 }}>Documents</h1>
        <span className="muted small">{q.running + q.waiting > 0 ? `${q.running} reading, ${q.waiting} waiting` : "Queue empty"}</span>
      </div>
      {user.role === "admin" && (
        <section className="card stack" aria-labelledby="up-h">
          <div>
            <h2 id="up-h" style={{ margin: 0, fontSize: 18 }}>Upload for {client.name}</h2>
            <p className="muted small" style={{ margin: "4px 0 0" }}>For receipts and bills they&rsquo;ve sent you another way. They&rsquo;re read and shown to the business like any other document, and recorded as sent by you.</p>
          </div>
          {client.status === "active" ? <Uploader light clientId={id} openLinks={false} /> : <p className="notice notice-warn" style={{ margin: 0 }}>{client.name} isn&rsquo;t active yet. Activate it to send documents for it.</p>}
        </section>
      )}
      {docs.length === 0 ? (
        <div className="card empty">Nothing sent yet.</div>
      ) : (
        <div className="card table-wrap">
          <table className="data">
            <thead>
              <tr><th scope="col">Sent</th><th scope="col">Supplier or file</th><th scope="col">Date</th><th scope="col" className="r">Total</th><th scope="col">Flags</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id} className={d.deletedAt ? "row-deleted" : undefined}>
                  <td className="nowrap">{d.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Barbados" })}</td>
                  <td><Link href={`/admin/documents/${d.id}`}>{d.supplierName ?? d.fileName}</Link></td>
                  <td className="nowrap">{dayLabel(d.docDate) ?? "–"}</td>
                  <td className="r num nowrap">{d.total === null ? "–" : amount(Number(d.total))}</td>
                  <td>{d.flags.length ? <span title={d.flags.map((f) => f.message).join("\n")}>{d.flags.length} {d.flags.some((f) => f.code.startsWith("DUPLICATE") || f.code === "POSSIBLE_DUPLICATE") ? "incl. duplicate" : ""}</span> : "–"}</td>
                  <td>
                    {d.deletedAt ? (
                      <span className="badge badge-muted">Deleted by business</span>
                    ) : (
                      <span className={`badge ${STATUS[d.status].cls}`}>{d.status === "received" && d.attempts > 0 ? `Retrying (${d.attempts} of 3)` : STATUS[d.status].label}</span>
                    )}
                    {d.error && d.status !== "checking" && <div className="muted small">{d.error}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
