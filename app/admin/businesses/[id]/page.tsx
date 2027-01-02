import Link from "next/link";
import { SetupCodeButton } from "@/components/SetupCodeButton";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { BusinessFields, Notices } from "@/components/BusinessForm";
import { requireUser } from "@/lib/auth";
import { getClient, listImported, listPeople, readiness } from "@/lib/clients";
import { attentionCount, countDocuments } from "@/lib/documents";
import { eraseDate } from "@/lib/erase";
import type { ImportKind } from "@/lib/imports";
import { LEGAL } from "@/lib/legal";
import { STARTER_KINDS } from "@/lib/starter-chart";
import {
  addBusinessPerson, addStarterChart, addStarterVat, clearBusinessList, closeBusiness, deleteBusiness, eraseBusiness, reopenBusiness, importBusinessList, removeBusinessPerson, saveBusiness, saveFields, setBusinessStatus,
} from "../actions";

const STEPS = [
  { id: "details", label: "Business" },
  { id: "people", label: "People" },
  { id: "suppliers", label: "Suppliers" },
  { id: "accounts", label: "Accounts" },
  { id: "tax", label: "Tax codes" },
  { id: "finish", label: "Finish" },
] as const;

const IMPORTS: Record<string, { kind: ImportKind; title: string; help: string; example: string }> = {
  suppliers: {
    kind: "suppliers",
    title: "Supplier list",
    help: "Export the supplier (vendor) list from their books as CSV and upload it, or paste names one per line. Names are kept exactly as written, so imports match their books.",
    example: "Vendor\nL.A. Produce\nLashley & Waithe Fish Processors",
  },
  accounts: {
    kind: "accounts",
    title: "Chart of accounts",
    help: "Export the chart of accounts as CSV. Use the full account names, e.g. \u201c5000-2 Cost of Goods Sold:Food and Beverage Cost\u201d.",
    example: "Full name,Type\n5000-2 Cost of Goods Sold:Food and Beverage Cost,Cost of Goods Sold",
  },
  tax: {
    kind: "taxCodes",
    title: "Tax codes",
    help: "The VAT codes exactly as their books name them, with the rate. For QuickBooks these are usually \u201cNo VAT (0%)\u201d and \u201c17.5%\u201d.",
    example: "Tax code,Rate\nNo VAT (0%),0%\n17.5%,17.5%",
  },
};

export default async function Business({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser(["admin", "reviewer"]);
  const { id } = await params;
  const q = await searchParams;
  const db = await getDb();
  const client = await getClient(db, user, id).catch(() => null);
  if (!client) notFound();
  const isAdmin = user.role === "admin";
  const step = STEPS.some((s) => s.id === q.step) ? q.step! : "details";
  const [people, lists, ready, docCount, attention] = await Promise.all([listPeople(db, user, id), listImported(db, user, id), readiness(db, user, id), countDocuments(db, user, id), attentionCount(db, user, id)]);
  const done: Record<string, boolean> = {
    details: true,
    people: ready.owners > 0,
    suppliers: lists.suppliers.length > 0,
    accounts: ready.accounts > 0,
    tax: ready.taxCodes > 0,
    finish: client.status === "active",
  };
  const imp = IMPORTS[step];
  const items: { label: string; starter?: boolean }[] =
    step === "suppliers" ? lists.suppliers.map((s) => ({ label: s.name }))
      : step === "accounts" ? lists.accounts.map((a) => ({ label: a.type ? `${a.fullName} · ${a.type}` : a.fullName, starter: a.source === "starter" }))
        : lists.taxCodes.map((t) => ({ label: t.rate === null ? t.name : `${t.name} · ${(Number(t.rate) * 100).toFixed(1)}%`, starter: t.source === "starter" }));
  const starterCount = items.filter((i) => i.starter).length;

  return (
    <>
      <Link href="/admin" className="small">← Businesses</Link>
      <div className="row-between">
        <h1 className="display" style={{ margin: 0, fontSize: 28 }}>{client.name}</h1>
        <span className={client.status === "active" ? "badge" : client.status === "paused" ? "badge badge-muted" : "badge badge-warn"}>
          {client.status === "active" ? "Active" : client.status === "paused" ? "Paused" : "Setting up"}
        </span>
      </div>
      <Link href={`/admin/businesses/${id}/documents`} className="btn" style={{ alignSelf: "flex-start" }}>Documents ({docCount}) and upload</Link>

      <section className={`card review-card${client.managedReview ? " on" : ""}`} aria-labelledby="review-h">
        <div>
          <h2 id="review-h" style={{ margin: 0, fontSize: 18 }}>Outsourced review {client.managedReview ? <span className="badge">On</span> : <span className="badge badge-muted">Off</span>}</h2>
          <p className="muted small" style={{ margin: "4px 0 0" }}>
            {client.managedReview
              ? `Clerra fixes what needs attention for ${client.name}. ${attention === 0 ? "Nothing needs attention right now." : `${attention} ${attention === 1 ? "document needs" : "documents need"} attention.`}`
              : "When a business outsources fixing its receipts and invoices to Clerra, turn this on in the business details below. You can then open their statement to review and correct entries."}
          </p>
        </div>
        {client.managedReview && (
          <form action={`/admin/businesses/${id}/open`} method="post">
            <button type="submit" className="btn btn-primary">Open their statement</button>
          </form>
        )}
      </section>

      <nav aria-label="Setup steps">
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.id}>
              <Link href={`/admin/businesses/${id}?step=${s.id}`} aria-current={s.id === step ? "step" : undefined} className={done[s.id] ? "done" : undefined}>
                {i + 1}. {s.label}
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      <Notices ok={q.ok} error={q.error} />

      {step === "details" && (
        <div className="cards">
        {isAdmin ? (
          <form action={saveBusiness.bind(null, id)} className="card form">
            <BusinessFields client={client} />
            <button type="submit" className="btn btn-primary">Save</button>
          </form>
        ) : (
          <div className="card">Only an admin can change business details.</div>
        )}
      {isAdmin && (
        <form action={saveFields.bind(null, id)} className="card form custom-fields" aria-labelledby="fields-h">
          <h2 id="fields-h" style={{ margin: 0 }}>Custom fields</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Extra details this business tracks on every receipt, such as the unit, job or vehicle. They write it on the receipt; Clerra reads it, matches it to the list and adds it to the statement and exports. Leave a name empty to remove that field.
          </p>
          {[0, 1, 2].map((i) => {
            const f = client.customFields[i];
            return (
              <fieldset key={f?.key ?? `new${i}`} className="custom-field">
                <legend>Field {i + 1}</legend>
                <input type="hidden" name={`key${i}`} value={f?.key ?? ""} />
                <label>
                  Name
                  <input name={`label${i}`} defaultValue={f?.label ?? ""} placeholder={i === 0 ? "e.g. Unit" : "Optional"} maxLength={40} />
                </label>
                <label>
                  Allowed values
                  <textarea name={`values${i}`} rows={3} defaultValue={f?.values.join("\n") ?? ""} placeholder={"One per line or separated by commas, e.g.\nA203, A302, AS401"} />
                  <span className="hint">Leave empty to accept any text.{f?.values.length ? ` ${f.values.length} listed.` : ""}</span>
                </label>
                <label className="inline">
                  <input type="checkbox" name={`required${i}`} defaultChecked={f?.required ?? true} />
                  Required: a receipt without it needs attention
                </label>
              </fieldset>
            );
          })}
          <button type="submit" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>Save custom fields</button>
        </form>
      )}
      {isAdmin && docCount === 0 && client.status !== "active" && !client.closedAt && (
        <section className="card form danger-zone" style={{ alignSelf: "start" }} aria-labelledby="delete-h">
          <h2 id="delete-h">Delete this business</h2>
          <form action={deleteBusiness.bind(null, id)} className="form">
            <p className="muted small" style={{ margin: 0 }}>
              Removes {client.name}
              {people.length > 0 ? `, its ${people.length} ${people.length === 1 ? "person" : "people"} (they can no longer sign in),` : ""} and its supplier list, accounts and tax codes. This can&rsquo;t be undone.
            </p>
            <label>
              <span>Type <strong>{client.name}</strong> to confirm</span>
              <input name="confirmName" required autoComplete="off" data-lpignore="true" data-1p-ignore="true" />
            </label>
            <button type="submit" className="btn btn-danger">Delete business</button>
          </form>
        </section>
      )}
      {isAdmin && docCount > 0 && (
        <section className="card form danger-zone" style={{ alignSelf: "start" }} aria-labelledby="close-h">
          <h2 id="close-h">Close or erase this account</h2>
          {client.closedAt ? (
            <>
              <p style={{ margin: 0 }}>
                <strong>Closed on {client.closedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Barbados" })}.</strong>{" "}
                Everything will be erased permanently on {eraseDate(client.closedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Barbados" })}. Until then they can sign in to download their exports.
              </p>
              <form action={reopenBusiness.bind(null, id)}><button type="submit" className="btn">Reopen account</button></form>
            </>
          ) : (
            <form action={closeBusiness.bind(null, id)} className="form">
              <p className="muted small" style={{ margin: 0 }}>Closing pauses the business. Its documents, entries and people are erased permanently {LEGAL.closedAccountDays} days later, as the privacy statement promises. Reopen any time before then to keep everything.</p>
              <button type="submit" className="btn btn-danger-quiet">Close account</button>
            </form>
          )}
          <details style={{ marginTop: 8 }}>
            <summary>Erase everything now</summary>
            <form action={eraseBusiness.bind(null, id)} className="form" style={{ marginTop: 12 }}>
              <p className="muted small" style={{ margin: 0 }}>
                Only when the business asks for its data to be erased. Removes {client.name}, its {docCount} {docCount === 1 ? "document" : "documents"} with every file and reading, its entries, {people.length} {people.length === 1 ? "person" : "people"}, supplier list, accounts, tax codes and what Clerra learned. The audit log keeps only that it was erased, by you, and why. This can&rsquo;t be undone: make sure they have downloaded their exports.
              </p>
              <label>
                <span>Why it&rsquo;s being erased</span>
                <input name="reason" required placeholder="e.g. Owner asked by email on 29 Dec" autoComplete="off" />
              </label>
              <label>
                <span>Type <strong>{client.name}</strong> to confirm</span>
                <input name="confirmName" required autoComplete="off" data-lpignore="true" data-1p-ignore="true" />
              </label>
              <button type="submit" className="btn btn-danger">Erase everything permanently</button>
            </form>
          </details>
        </section>
      )}
      {isAdmin && docCount === 0 && client.status === "active" && (
        <section className="card danger-zone" style={{ alignSelf: "start" }}>
          <p className="muted small" style={{ margin: 0 }}>This business is active. Pause it on the Finish step before you can delete it.</p>
        </section>
      )}
        </div>
      )}

      {step === "people" && (
        <div className="cards">
          <section className="card stack" aria-labelledby="people-h">
            <h2 id="people-h">People ({people.length})</h2>
            {people.length === 0 ? <p className="muted" style={{ margin: 0 }}>No one yet. Add at least one owner.</p> : (
              <ul className="list">
                {people.map((p) => (
                  <li key={p.id} className="row-between">
                    <div>
                      <strong>{p.name}</strong> <span className="badge badge-muted">{p.role === "owner" ? "Owner" : "Staff"}</span>
                      <div className="muted small">{p.email}{p.whatsappNumber ? ` · ${p.whatsappNumber}` : ""}</div>
                      <div className="small" style={{ marginTop: 2 }}>
                        {p.passwordHash ? <span className="muted">Password set{p.lastSignInAt ? ` · last signed in ${p.lastSignInAt.toLocaleDateString("en-GB", { timeZone: "America/Barbados" })}` : ""}</span>
                          : p.setupCodeHash && p.setupCodeExpiresAt && p.setupCodeExpiresAt > new Date() ? <span className="muted">Waiting for first sign-in with their setup code</span>
                          : <span className="attn">No setup code yet: make one so they can sign in</span>}
                      </div>
                    </div>
                    {isAdmin && (
                      <div className="person-actions">
                        <SetupCodeButton clientId={id} personId={p.id} name={p.name} email={p.email} hasPassword={!!p.passwordHash} canEmail={!!process.env.RESEND_API_KEY?.trim() && !!process.env.EMAIL_FROM?.trim()} />
                        <form action={removeBusinessPerson.bind(null, id, p.id)}>
                          <button type="submit" className="btn btn-quiet" aria-label={`Remove ${p.name}`}>Remove</button>
                        </form>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {isAdmin && (
            <form action={addBusinessPerson.bind(null, id)} className="card form" aria-labelledby="add-h">
              <h2 id="add-h">Add a person</h2>
              <label>Name<input name="name" required autoComplete="name" /></label>
              <label>Email<input name="email" type="email" required inputMode="email" autoComplete="email" /><span className="hint">They sign in with this email. After adding them, make a setup code and send it to them.</span></label>
              <label>WhatsApp number<input name="whatsappNumber" type="tel" inputMode="tel" placeholder="+1 246 555 0123" /><span className="hint">Optional for now. Used when WhatsApp is switched on.</span></label>
              <label>
                Role
                <select name="role" defaultValue={people.some((p) => p.role === "owner") ? "staff" : "owner"}>
                  <option value="owner">Owner: approves entries and downloads exports</option>
                  <option value="staff">Staff: sends receipts</option>
                </select>
              </label>
              <button type="submit" className="btn btn-primary">Add person</button>
            </form>
          )}
        </div>
      )}

      {imp && (
        <div className="cards">
          <section className="card stack" aria-labelledby="list-h">
            <div className="row-between">
              <h2 id="list-h" style={{ margin: 0 }}>{imp.title} ({items.length})</h2>
              {isAdmin && items.length > 0 && (
                <form action={clearBusinessList.bind(null, id, imp.kind)}>
                  <button type="submit" className="btn btn-quiet">Clear list</button>
                </form>
              )}
            </div>
            {items.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing imported yet.</p> : (
              <ul className="list preview">{items.map((n) => (
                <li key={n.label} style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>{n.label}</span>
                  {n.starter && <span className="badge badge-muted" style={{ flex: "none" }}>Starter</span>}
                </li>
              ))}</ul>
            )}
            {step === "accounts" && starterCount > 0 && (
              <div className="notice notice-warn">
                {starterCount} {starterCount === 1 ? "account is" : "accounts are"} Clerra&rsquo;s suggestion, not from their books. Agree them with the owner or bookkeeper, and create them in the books before the first export.{" "}
                <a href={`/admin/businesses/${id}/chart.csv`} download>Download the chart as CSV</a> to import into QuickBooks or Zoho.
              </div>
            )}
          </section>
          {isAdmin && (
            <form action={importBusinessList.bind(null, id, imp.kind)} className="card form" aria-labelledby="imp-h">
              <h2 id="imp-h">Import</h2>
              <p className="muted small" style={{ margin: 0 }}>{imp.help}</p>
              <label>CSV file<input type="file" name="file" accept=".csv,text/csv,text/plain" /></label>
              <label>
                Or paste the list
                <textarea name="text" placeholder={imp.example} />
              </label>
              <button type="submit" className="btn btn-primary">Import</button>
              <p className="muted small" style={{ margin: 0 }}>Names already on the list are kept as they are. Importing again only adds new ones.</p>
            </form>
          )}
          {isAdmin && step === "accounts" && (
            <form action={addStarterChart.bind(null, id)} className="card form" aria-labelledby="starter-h">
              <h2 id="starter-h">No usable chart of accounts?</h2>
              <p className="muted small" style={{ margin: 0 }}>Start them with Clerra&rsquo;s chart for their kind of business: the usual cost of sales and expense accounts for a small Barbados business. They&rsquo;re marked as starter accounts so everyone knows they were suggested. You can still import their own accounts later.</p>
              <label>
                Kind of business
                <select name="kind" defaultValue="general">
                  {STARTER_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <button type="submit" className="btn">Add the starter chart</button>
            </form>
          )}
          {isAdmin && step === "tax" && items.length === 0 && (
            <form action={addStarterVat.bind(null, id)} className="card form" aria-labelledby="vat-h">
              <h2 id="vat-h">No tax code list?</h2>
              <p className="muted small" style={{ margin: 0 }}>Add the two codes QuickBooks uses for Barbados VAT: &ldquo;No VAT (0%)&rdquo; and the standard rate from Settings.</p>
              <button type="submit" className="btn">Add the standard VAT codes</button>
            </form>
          )}
        </div>
      )}

      {step === "finish" && (
        <section className="card stack" style={{ maxWidth: 640 }} aria-labelledby="finish-h">
          <h2 id="finish-h">Ready to go?</h2>
          <ul className="list">
            <li className="row-between"><span>At least one owner</span><span className={ready.owners ? "badge" : "badge badge-warn"}>{ready.owners ? `${ready.owners} added` : "Missing"}</span></li>
            <li className="row-between"><span>Supplier list</span><span className={lists.suppliers.length ? "badge" : "badge badge-muted"}>{lists.suppliers.length ? `${lists.suppliers.length} suppliers` : "Optional, recommended"}</span></li>
            <li className="row-between"><span>Chart of accounts</span><span className={ready.accounts ? "badge" : "badge badge-warn"}>{ready.accounts ? `${ready.accounts} accounts` : "Missing"}</span></li>
            <li className="row-between"><span>Tax codes</span><span className={ready.taxCodes ? "badge" : "badge badge-warn"}>{ready.taxCodes ? `${ready.taxCodes} codes` : "Missing"}</span></li>
          </ul>
          {isAdmin && (
            <div className="row-between">
              {client.status !== "active" ? (
                <form action={setBusinessStatus.bind(null, id, "active")}>
                  <button type="submit" className="btn btn-primary" disabled={ready.missing.length > 0}>Activate business</button>
                </form>
              ) : (
                <form action={setBusinessStatus.bind(null, id, "paused")}>
                  <button type="submit" className="btn">Pause business</button>
                </form>
              )}
              {client.status === "paused" && (
                <form action={setBusinessStatus.bind(null, id, "active")}><button type="submit" className="btn btn-primary">Reactivate</button></form>
              )}
            </div>
          )}
          {ready.missing.length > 0 && <p className="muted small" style={{ margin: 0 }}>Still needed: {ready.missing.join(", ")}.</p>}
        </section>
      )}
    </>
  );
}
