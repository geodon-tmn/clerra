/**
 * Read a secret, tolerating the usual copy-paste slips: surrounding spaces or
 * line breaks, wrapping quotes, or the whole "NAME=value" line pasted as the value.
 */
export function cleanSecret(name: string): string | undefined {
  let v = process.env[name];
  if (!v) return undefined;
  v = v.trim();
  if (v.startsWith(`${name}=`)) v = v.slice(name.length + 1).trim();
  v = v.replace(/^["']|["']$/g, "").trim();
  return v || undefined;
}

/** A description of a key's shape that never reveals the key. */
export function describeKey(value: string | undefined, expectedPrefix: string): string {
  if (!value) return "missing";
  const parts = [`${value.length} characters`];
  parts.push(value.startsWith(expectedPrefix) ? `starts with "${expectedPrefix}"` : `doesn't start with "${expectedPrefix}"`);
  if (/\s/.test(value)) parts.push("contains spaces or line breaks");
  return parts.join(", ");
}
