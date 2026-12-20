import Link from "next/link";
import { appContext } from "@/lib/app";

const BOOKS: Record<string, string> = { qbo: "QuickBooks Online", qbd: "QuickBooks Desktop", zoho: "Zoho Books", csv: "a CSV file", xlsx: "Excel" };

/** Export files for the business's books (EXP). Building the files comes with the exports milestone. */
export default async function Exports() {
  const { client } = await appContext();
  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Exports</h1>
          <p className="page-sub">Files to import into {BOOKS[client?.booksType ?? "qbo"]}, laid out the way your bookkeeper imports them.</p>
        </div>
      </header>
      <div className="card empty">
        Exports are coming next. Meanwhile, the <Link href="/app/statement">Purchase statement</Link> shows every bill and line item for the month.
      </div>
    </>
  );
}
