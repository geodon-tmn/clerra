import { getDb } from "@/db";
import { DocList } from "@/components/app/DocList";
import { appContext } from "@/lib/app";
import { listDocuments } from "@/lib/documents";

/** Everything the business has sent, newest first. */
export default async function Receipts() {
  const { user, client } = await appContext();
  const docs = client ? await listDocuments(await getDb(), user, client.id, 500) : [];
  return (
    <>
      <header className="app-head"><h1 className="display">Receipts</h1></header>
      <p className="muted" style={{ margin: 0 }}>Everything you&rsquo;ve sent, newest first. Each one is checked by our team before it goes into an export.</p>
      {docs.length === 0 ? <div className="card empty">Nothing sent yet. Send receipts from Home.</div> : <div className="card"><DocList docs={docs} /></div>}
    </>
  );
}
