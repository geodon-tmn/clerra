/**
 * Form actions (Next.js Server Actions) are refused when the page's address doesn't match the
 * server's. On Replit, requests arrive through Replit's proxy, so the addresses differ.
 *
 * Allowed: this Repl's own addresses (REPLIT_DEV_DOMAIN, REPLIT_DOMAINS), any Replit address, and
 * the app's address from APP_URL. Any other site is still refused.
 */
const hostOf = (url) => {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
};

const replitHosts = [
  process.env.REPLIT_DEV_DOMAIN,
  ...(process.env.REPLIT_DOMAINS ?? "").split(","),
]
  .map((h) => h?.trim())
  .filter(Boolean);

// Any Replit address is allowed too, in case this Repl's address differs from what Replit reports.
// That stays safe: a request from another Replit site carries no Clerra sign-in cookie (they're
// SameSite=Lax), so it fails the sign-in check.
const allowedOrigins = [...replitHosts, "**.replit.dev", "**.repl.co", "**.replit.app", hostOf(process.env.APP_URL)].filter(Boolean);

/** @type {import("next").NextConfig} */
const nextConfig = {
  serverExternalPackages: ["sharp", "heic-convert", "@electric-sql/pglite", "postgres", "exceljs", "@replit/object-storage"],
  experimental: {
    serverActions: { allowedOrigins },
  },
};

export default nextConfig;
