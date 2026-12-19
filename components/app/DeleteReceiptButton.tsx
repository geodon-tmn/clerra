"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteReceipts } from "@/app/app/receipts/actions";

/** Delete one receipt from its own page. */
export function DeleteReceiptButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="btn btn-danger-quiet"
        disabled={busy}
        onClick={async () => {
          if (!window.confirm(`Delete ${label}? It will be removed from your receipts and won't be exported.`)) return;
          setBusy(true);
          const res = await deleteReceipts([id]);
          if (res.error) {
            setError(res.error);
            setBusy(false);
            return;
          }
          router.push("/app/receipts?deleted=1");
          router.refresh();
        }}
      >
        {busy ? "Deleting…" : "Delete receipt"}
      </button>
      {error && <p className="notice notice-error" role="alert" style={{ margin: 0 }}>{error}</p>}
    </>
  );
}
