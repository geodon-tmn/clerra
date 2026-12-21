"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Sends the export form (the browser downloads the file), then refreshes the page's history and counts. */
export function ExportForm({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <form
      action="/app/exports/download"
      method="post"
      className="form export-form"
      onSubmit={() => {
        setBusy(true);
        setTimeout(() => { router.refresh(); setBusy(false); }, 2500);
      }}
      aria-busy={busy}
    >
      {children}
    </form>
  );
}
