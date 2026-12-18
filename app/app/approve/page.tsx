import { appContext } from "@/lib/app";

export default async function Approve() {
  const { client } = await appContext();
  return (
    <>
      <header className="app-head"><h1 className="display">Ready to approve</h1></header>
      <p className="muted" style={{ margin: 0 }}>
        {client?.approvalMode === "automatic"
          ? "Checked entries go straight into your next export. You can switch to approving them first in Account."
          : "Checked by our team. Approve entries here and they go into your next export file."}
      </p>
      <div className="card empty">Nothing to approve yet.</div>
    </>
  );
}
