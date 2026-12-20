"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteReceipts } from "@/app/app/documents/actions";

/**
 * Delete one receipt from its own page. The confirmation is part of the page, not a browser
 * pop-up: pop-ups are blocked in some places, such as Replit's preview pane.
 */
export function DeleteReceiptButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await deleteReceipts([id]);
      if (res.error) throw new Error(res.error);
      router.push("/app/documents?deleted=1");
      router.refresh();
    } catch (e) {
      setError((e as Error).message || "Couldn't delete the receipt. Try again.");
      setBusy(false);
    }
  };

  if (!asking) {
    return (
      <button type="button" className="btn btn-danger-quiet" onClick={() => setAsking(true)}>
        Delete receipt
      </button>
    );
  }
  return (
    <div className="confirm-box" role="alertdialog" aria-labelledby={`del-${id}`}>
      <p id={`del-${id}`} style={{ margin: 0 }}>
        Delete {label}? It will be removed from your receipts and won&rsquo;t be exported.
      </p>
      <div className="confirm-actions">
        <button type="button" className="btn btn-danger" onClick={confirm} disabled={busy} autoFocus>
          {busy ? "Deleting…" : "Yes, delete"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setAsking(false)} disabled={busy}>
          Keep it
        </button>
      </div>
      {error && <p className="notice notice-error" role="alert" style={{ margin: 0 }}>{error}</p>}
    </div>
  );
}
