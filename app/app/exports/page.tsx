import { appContext } from "@/lib/app";

const BOOKS: Record<string, string> = { qbo: "QuickBooks Online", qbd: "QuickBooks Desktop", zoho: "Zoho Books", csv: "your spreadsheet", xlsx: "Excel" };

export default async function Exports() {
  const { client } = await appContext();
  return (
    <>
      <header className="app-head"><h1 className="display">Exports</h1></header>
      <p className="muted" style={{ margin: 0 }}>Files ready to import into {BOOKS[client?.booksType ?? "qbo"]}.</p>
      <div className="card empty">Your first export appears here after your receipts are checked.</div>
    </>
  );
}
