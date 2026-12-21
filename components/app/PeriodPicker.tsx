"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * Choose what a page covers: a month of a year, a whole year, or everything (All). Month and year
 * are chosen separately, so any month of any year can be picked. Keeps the page's other settings.
 */
export function PeriodPicker({ years, year, month }: { years: number[]; year: number | "all"; month: number | "all" }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const go = (y: number | "all", m: number | "all") => {
    const next = new URLSearchParams(params.toString());
    next.delete("month");
    next.delete("year");
    if (y === "all") next.set("year", "all");
    else { next.set("year", String(y)); next.set("month", String(m)); }
    router.push(`${path}?${next.toString()}`);
  };
  const all = year === "all";
  return (
    <div className="period" role="group" aria-label="Period">
      <label className="month-picker">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        <span className="sr-only">Month</span>
        <select value={all ? "all" : String(month)} disabled={all} onChange={(e) => go(year === "all" ? new Date().getFullYear() : year, e.target.value === "all" ? "all" : Number(e.target.value))}>
          <option value="all">All months</option>
          {MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
        </select>
      </label>
      <label className="month-picker">
        <span className="sr-only">Year</span>
        <select value={all ? "all" : String(year)} onChange={(e) => (e.target.value === "all" ? go("all", "all") : go(Number(e.target.value), month === "all" || all ? "all" : month))}>
          <option value="all">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <button type="button" className={`btn period-all${all ? " on" : ""}`} aria-pressed={all} onClick={() => go("all", "all")}>All</button>
    </div>
  );
}
