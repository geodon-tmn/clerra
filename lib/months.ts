/** Months, in Barbados time (UTC-4 all year). */
export const thisMonth = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "America/Barbados" }).slice(0, 7);

export const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** The months to offer: the last 12, plus any month that has entries, newest first. */
export function monthOptions(entryMonths: string[], now = new Date()) {
  const set = new Set(entryMonths.filter((m) => /^\d{4}-\d{2}$/.test(m)));
  const [y, m] = thisMonth(now).split("-").map(Number);
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 15));
    set.add(d.toISOString().slice(0, 7));
  }
  return [...set].sort().reverse();
}

/** A ?month= value if it's valid, else this month. */
export const pickMonth = (v: string | undefined, allowAll = false) => (v === "all" && allowAll ? "all" : v && /^\d{4}-\d{2}$/.test(v) ? v : thisMonth());

/* ---------- Periods: a month, a whole year, or everything (POR-04) ---------- */
export type Period = { year: number | "all"; month: number | "all" };
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * Read ?year= and ?month= (1–12 or "all"). Also understands the older ?month=YYYY-MM and ?month=all.
 * With nothing chosen, `fallback` decides: this month, or everything.
 */
export function pickPeriod(sp: { year?: string; month?: string }, fallback: "month" | "all" = "month", now = new Date()): Period {
  const [ty, tm] = thisMonth(now).split("-").map(Number);
  const m = sp.month?.trim();
  if (m && /^\d{4}-\d{2}$/.test(m)) return { year: Number(m.slice(0, 4)), month: Number(m.slice(5)) };
  const y = sp.year?.trim();
  if (y === "all" || (!y && m === "all")) return { year: "all", month: "all" };
  const year = y && /^\d{4}$/.test(y) ? Number(y) : undefined;
  const month = m === "all" ? "all" : m && /^\d{1,2}$/.test(m) && Number(m) >= 1 && Number(m) <= 12 ? Number(m) : undefined;
  if (year === undefined && month === undefined) return fallback === "all" ? { year: "all", month: "all" } : { year: ty, month: tm };
  return { year: year ?? ty, month: month ?? (year !== undefined ? "all" : tm) };
}

/** Is a "YYYY-MM" month inside the period? */
export function inPeriod(ym: string, p: Period) {
  if (p.year === "all") return true;
  if (Number(ym.slice(0, 4)) !== p.year) return false;
  return p.month === "all" || Number(ym.slice(5, 7)) === p.month;
}

export function periodLabel(p: Period) {
  if (p.year === "all") return "all time";
  if (p.month === "all") return String(p.year);
  return `${MONTH_NAMES[p.month - 1]} ${p.year}`;
}

/** The query string for a period, e.g. "year=2026&month=11" or "year=all". */
export function periodQuery(p: Period) {
  return p.year === "all" ? "year=all" : `year=${p.year}&month=${p.month}`;
}

/** Years to offer: this year, last year, and any year with documents, newest first. */
export function yearOptions(entryMonths: string[], now = new Date()) {
  const y = Number(thisMonth(now).slice(0, 4));
  const set = new Set([y, y - 1]);
  for (const m of entryMonths) if (/^\d{4}-\d{2}$/.test(m)) set.add(Number(m.slice(0, 4)));
  return [...set].sort((a, b) => b - a);
}
