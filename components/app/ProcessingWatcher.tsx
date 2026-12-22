"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * While documents are being read, checks on just those documents every few seconds (a small
 * request) and refreshes the page once when any of them is done, so Processing turns into Ready or
 * Needs attention by itself. Pauses while the tab is hidden (NFR-01).
 */
export function ProcessingWatcher({ ids, clientId }: { ids: string[]; clientId?: string }) {
  const router = useRouter();
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    let stop = false;
    let busy = false;
    const tick = async () => {
      if (stop || busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch(`/api/documents?ids=${key}${clientId ? `&clientId=${encodeURIComponent(clientId)}` : ""}`, { cache: "no-store" });
        if (res.ok) {
          const { documents } = (await res.json()) as { documents: { id: string; status: string }[] };
          if (!stop && documents.some((d) => d.status !== "received" && d.status !== "reading")) router.refresh();
        }
      } catch {}
      busy = false;
    };
    const t = setInterval(tick, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [key, clientId, router]);
  return null;
}
