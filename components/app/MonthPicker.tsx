"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

const label = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** Choose the month a page shows. Keeps the page's other settings (search, view). */
export function MonthPicker({ months, value, allowAll = false }: { months: string[]; value: string; allowAll?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="month-picker">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
      <span className="sr-only">Month</span>
      <select
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set("month", e.target.value);
          router.push(`${path}?${next.toString()}`);
        }}
      >
        {allowAll && <option value="all">All months</option>}
        {months.map((m) => <option key={m} value={m}>{label(m)}</option>)}
      </select>
    </label>
  );
}
