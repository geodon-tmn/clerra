/**
 * Form actions (Next.js Server Actions) are refused when the page's address doesn't match the
 * server's. On Replit, requests arrive through Replit's proxy, so the addresses differ.
 *
 * Allowed: this Repl's own addresses, which Replit provides in REPLIT_DEV_DOMAIN and
 * REPLIT_DOMAINS, plus the app's address from APP_URL. Only if Replit provides none (an older
 * Repl) are all Replit addresses allowed. Any other site is still refused.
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

const allowedOrigins = [
  ...(replitHosts.length ? replitHosts : ["**.replit.dev", "**.repl.co", "**.replit.app"]),
  hostOf(process.env.APP_URL),
].filter(Boolean);

/** @type {import("next").NextConfig} */
const nextConfig = {
  serverExternalPackages: ["sharp", "heic-convert", "@electric-sql/pglite", "postgres", "exceljs", "@replit/object-storage"],
  experimental: {
    serverActions: { allowedOrigins },
  },
};

export default nextConfig;
