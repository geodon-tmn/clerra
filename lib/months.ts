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
