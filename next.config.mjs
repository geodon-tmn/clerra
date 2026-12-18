/** @type {import("next").NextConfig} */
const nextConfig = {
  serverExternalPackages: ["sharp", "heic-convert", "@electric-sql/pglite", "postgres"],
};

export default nextConfig;
