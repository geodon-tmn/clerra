/**
 * The whole reason for an error, for logs (NFR-05). A failed database query's message is only
 * "Failed query: <sql>"; what the database actually said (a missing column, a closed connection,
 * a suspended database) is in its `cause`, with a Postgres error code.
 */
export function errorText(e: unknown): string {
  const parts: string[] = [];
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 4; depth++) {
    const err = cur as { message?: string; code?: string; detail?: string; hint?: string; cause?: unknown };
    const bits = [err.message ?? String(cur)];
    if (err.code) bits.push(`code ${err.code}`);
    if (err.detail) bits.push(`detail: ${err.detail}`);
    if (err.hint) bits.push(`hint: ${err.hint}`);
    parts.push(bits.join(" | "));
    cur = err.cause;
  }
  // Long SQL in a "Failed query" message hides the reason: keep its first line short.
  return parts.map((p, i) => (i === 0 && p.length > 300 ? p.slice(0, 300) + "…" : p)).join("\n  caused by: ");
}
