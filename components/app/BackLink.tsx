"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { previousPage } from "./lastPage";

const NAMES: [RegExp, string][] = [
  [/^\/app\/statement/, "Statement"],
  [/^\/app\/attention/, "Needs attention"],
  [/^\/app\/documents\/?$/, "Documents"],
  [/^\/app\/suppliers/, "Suppliers"],
  [/^\/app\/insights/, "Insights"],
  [/^\/app\/exports/, "Exports"],
  [/^\/app\/?$/, "Home"],
];

/**
 * "Back" to the page the person came from (Statement, Needs attention, Home…), keeping its month,
 * view and search, rather than always to Documents. Falls back to Documents when opened directly.
 */
export function BackLink({ fallback = "/app/documents", fallbackLabel = "Documents" }: { fallback?: string; fallbackLabel?: string }) {
  const [from, setFrom] = useState<{ label: string; href: string } | null>(null);
  useEffect(() => {
    // Wait a tick so the page tracker has noted this page first.
    const t = setTimeout(() => {
      const prev = previousPage();
      if (prev) setFrom({ label: NAMES.find(([re]) => re.test(prev.split("?")[0]))?.[1] ?? "Back", href: prev });
    }, 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <Link href={from?.href ?? fallback} className="small back-link">
      ← {from ? from.label : fallbackLabel}
    </Link>
  );
}
