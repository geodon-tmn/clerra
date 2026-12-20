import { getDb } from "@/db";
import { toRow } from "@/components/app/entries";
import { amount, shortDay } from "@/components/app/format";
import { MonthPicker } from "@/components/app/MonthPicker";
import { appContext } from "@/lib/app";
import { listImported } from "@/lib/clients";
import { listEntries } from "@/lib/documents";
import { monthLabel, monthOptions, pickMonth } from "@/lib/months";

/** Who the business buys from: documents and spend per supplier for a month. */
export default async function Suppliers({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { user, client } = await appContext();
  const month = pickMonth((await searchParams).month, true);
  const db = await getDb();
  const all = client ? (await listEntries(db, user, client.id)).map(toRow) : [];
  const list = client ? (await listImported(db, user, client.id)).suppliers : [];
  const rows = all.filter((r) => r.supplier && r.status.label !== "Processing" && (month === "all" || r.month === month));
  const by = new Map<string, { name: string; docs: number; total: number; last: string | null; known: boolean }>();
  const known = new Set(list.map((s) => s.name.toLowerCase()));
  for (const r of rows) {
    const key = r.supplier!.toLowerCase();
    const s = by.get(key) ?? { name: r.supplier!, docs: 0, total: 0, last: null, known: known.has(key) };
    s.docs++;
    if (r.currency === "BBD") s.total += r.total ?? 0;
    if (r.dateIso && (!s.last || r.dateIso > s.last)) s.last = r.dateIso;
    by.set(key, s);
  }
  const suppliers = [...by.values()].sort((a, b) => b.total - a.total);
  const iso = (d: string | null) => (d ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : null);
  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Suppliers</h1>
          <p className="page-sub">{month === "all" ? "Everyone you've bought from" : `Who you bought from in ${monthLabel(month)}`}. {list.length > 0 && `${list.length} suppliers on your list from your books.`}</p>
        </div>
        <MonthPicker months={monthOptions(all.map((r) => r.month))} value={month} allowAll />
      </header>
      <section className="card card-flush">
        {suppliers.length === 0 ? (
          <p className="empty" style={{ margin: 0 }}>No documents for this period yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="statement">
              <thead><tr><th scope="col">Supplier</th><th scope="col" className="r">Documents</th><th scope="col">Latest bill</th><th scope="col" className="r">Spent (BBD)</th><th scope="col">In your books</th></tr></thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.name}>
                    <td><a className="strong" href={`/app/documents?q=${encodeURIComponent(s.name)}`}>{s.name}</a></td>
                    <td className="r num">{s.docs}</td>
                    <td className="nowrap">{shortDay(iso(s.last)) ?? <span className="muted">–</span>}</td>
                    <td className="r num strong">{amount(s.total)}</td>
                    <td>{s.known ? <span className="pill pill-ok">Yes</span> : <span className="pill pill-muted">New</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
