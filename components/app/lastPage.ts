/**
 * The page in the app the person was on before this one (path and query, e.g.
 * "/app/statement?year=2026&month=11&view=bills"), kept for this tab only. Moving between pages
 * inside the app doesn't update document.referrer, so the app remembers it itself.
 */
const KEY = "clerra:pages";

export function notePage(url: string) {
  try {
    const [, cur] = JSON.parse(sessionStorage.getItem(KEY) ?? "[null,null]") as [string | null, string | null];
    if (cur === url) return;
    sessionStorage.setItem(KEY, JSON.stringify([cur, url]));
  } catch {}
}

/** The previous page, if it was a different page in the app. */
export function previousPage(): string | null {
  try {
    const [prev, cur] = JSON.parse(sessionStorage.getItem(KEY) ?? "[null,null]") as [string | null, string | null];
    const here = location.pathname + location.search;
    if (!prev || cur !== here || !prev.startsWith("/app") || prev.split("?")[0] === location.pathname) return null;
    return prev;
  } catch {
    return null;
  }
}
