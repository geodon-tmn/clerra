import Link from "next/link";
import { getDb } from "@/db";
import { EntriesTable } from "@/components/app/EntriesTable";
import { toRow } from "@/components/app/entries";
import { appContext } from "@/lib/app";
import { listEntries } from "@/lib/documents";

/**
 * Receipts that need the business's attention (POR-05): what's wrong is shown in each row, and
 * opening one lets them fix it or say it looks right.
 */
export default async function Review() {
  const { user, client } = await appContext();
  const rows = client ? (await listEntries(await getDb(), user, client.id)).map(toRow) : [];
  const todo = rows.filter((r) => r.status.label === "Needs a look" || r.status.label === "Couldn't read");
  return (
    <>
      <header className="app-head"><h1 className="display">Review</h1></header>
      <p className="muted" style={{ margin: 0 }}>
        Receipts we couldn&rsquo;t read fully, or where something doesn&rsquo;t add up. Each row says what&rsquo;s wrong. Open one to fix it, or to say it looks right.
      </p>
      {todo.length === 0 ? (
        <div className="card empty">
          All clear. Nothing needs a look.{rows.length > 0 && <> <Link href="/app/receipts">See all receipts</Link></>}
        </div>
      ) : (
        <section className="card card-flush" aria-label="Receipts that need a look"><EntriesTable rows={todo} showTotals={false} /></section>
      )}
    </>
  );
}
