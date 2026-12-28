import type { Client } from "@/db/schema";

/** Business details fields, shared by enrolment and editing (ADM-01). */
export function BusinessFields({ client, defaults }: { client?: Client; defaults?: { name?: string; booksType?: Client["booksType"] } }) {
  return (
    <>
      <label>
        Business name
        <input name="name" required defaultValue={client?.name ?? defaults?.name} autoComplete="organization" />
      </label>
      <label>
        Books they use
        <select name="booksType" defaultValue={client?.booksType ?? defaults?.booksType ?? "qbo"}>
          <option value="qbo">QuickBooks Online</option>
          <option value="qbd">QuickBooks Desktop</option>
          <option value="zoho">Zoho Books</option>
          <option value="xlsx">Excel</option>
          <option value="csv">CSV or another tool</option>
        </select>
      </label>
      <label>
        Currency
        <select name="currency" defaultValue={client?.currency ?? "BBD"}>
          <option value="BBD">BBD</option>
          <option value="USD">USD</option>
        </select>
      </label>
      <label>
        Before entries are exported
        <select name="approvalMode" defaultValue={client?.approvalMode ?? "client_approves"}>
          <option value="client_approves">The owner approves them first</option>
          <option value="automatic">Include them automatically once checked</option>
        </select>
        <span className="hint">The owner can change this later in the app.</span>
      </label>
      <label>
        Plan
        <select name="plan" defaultValue={client?.plan ?? ""}>
          <option value="">Not chosen yet</option>
          <option value="starter">Starter: 25 documents a month</option>
          <option value="growth">Growth: 75 documents a month</option>
          <option value="pro">Pro: 150 documents a month</option>
          <option value="business">Business: 300 documents a month</option>
        </select>
      </label>
      <label className="inline">
        <input type="checkbox" name="vatRegistered" defaultChecked={client?.vatRegistered ?? true} />
        VAT registered
      </label>
      <label className="inline">
        <input type="checkbox" name="managedReview" defaultChecked={client?.managedReview ?? false} />
        Outsourced review: Clerra fixes what needs attention
      </label>
    </>
  );
}

export function Notices({ ok, error }: { ok?: string; error?: string }) {
  return (
    <>
      {ok && <div className="notice notice-ok" role="status">{ok}</div>}
      {error && <div className="notice notice-error" role="alert">{error}</div>}
    </>
  );
}
