"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { notePage } from "./lastPage";

/**
 * A thin bar across the top from the moment a link inside the app is clicked until the new page
 * shows, so a click always gets an immediate response even on a slow connection.
 */
export function NavProgress() {
  const path = usePathname();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setBusy(false);
    const q = params.toString();
    notePage(path + (q ? `?${q}` : ""));
  }, [path, params]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      setBusy(true);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return busy ? <div className="nav-progress" role="progressbar" aria-label="Loading page" /> : null;
}
