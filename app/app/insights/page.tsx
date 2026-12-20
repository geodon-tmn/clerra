import { getDb } from "@/db";
import { toRow } from "@/components/app/entries";
import { amount } from "@/components/app/format";
import { MonthPicker } from "@/components/app/MonthPicker";
import { appContext } from "@/lib/app";
import { listEntries } from "@/lib/documents";
import { monthLabel, monthOptions, pickMonth } from "@/lib/months";

function Bars({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="bars">
      {items.map((i) => (
        <li key={i.label}>
          <span className="bar-label">{i.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(i.value / max) * 100}%` }} /></span>
          <span className="bar-value num">{amount(i.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Where the money went in a month (POR-06): totals, by account and by supplier. Totals are in BBD. */
export default async function Insights({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { user, client } = await appContext();
  const month = pickMonth((await searchParams).month);
  const all = client ? (await listEntries(await getDb(), user, client.id)).map(toRow) : [];
  const rows = all.filter((r) => r.month === month && r.currency === "BBD" && r.total !== null);
  const total = rows.reduce((t, r) => t + (r.total ?? 0), 0);
  const vat = rows.reduce((t, r) => t + (r.vat ?? 0), 0);
  const group = (key: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + (r.total ?? 0));
    return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };
  const byAccount = group((r) => r.category ?? "No account yet");
  const bySupplier = group((r) => r.supplier ?? "Unknown supplier").slice(0, 8);
  const unpaid = rows.filter((r) => r.paymentStatus === "unpaid").reduce((t, r) => t + (r.total ?? 0), 0);
  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Insights</h1>
          <p className="page-sub">Where your money went in {monthLabel(month)}. Amounts in BBD.</p>
        </div>
        <MonthPicker months={monthOptions(all.map((r) => r.month))} value={month} />
      </header>
      <div className="stat-grid">
        <div className="stat-card"><span><span className="stat-label">Spent</span><strong className="stat-value num">{amount(total)}</strong></span></div>
        <div className="stat-card"><span><span className="stat-label">VAT paid</span><strong className="stat-value num">{amount(vat)}</strong></span></div>
        <div className="stat-card"><span><span className="stat-label">Bills not yet paid</span><strong className="stat-value num">{amount(unpaid)}</strong></span></div>
        <div className="stat-card"><span><span className="stat-label">Documents</span><strong className="stat-value">{rows.length}</strong></span></div>
      </div>
      {rows.length === 0 ? (
        <div className="card empty">No documents for {monthLabel(month)} yet.</div>
      ) : (
        <div className="home-grid even">
          <section className="card"><h2 className="card-title">By account</h2><Bars items={byAccount} /></section>
          <section className="card"><h2 className="card-title">Top suppliers</h2><Bars items={bySupplier} /></section>
        </div>
      )}
    </>
  );
}
