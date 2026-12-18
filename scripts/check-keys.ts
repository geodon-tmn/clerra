/**
 * Check each model's API key with a tiny request (a fraction of a cent).
 * Never prints the keys themselves.
 *
 *   npm run check-keys
 */
import { existsSync } from "node:fs";
import { configuredProviders } from "../lib/extract/providers";
import { cleanSecret, describeKey } from "../lib/extract/providers/env";
import sharp from "sharp";

if (existsSync(".env")) process.loadEnvFile(".env");

const KEYS: [string, string, string][] = [
  ["anthropic", "ANTHROPIC_API_KEY", "sk-ant-"],
  ["openai", "OPENAI_API_KEY", "sk-"],
  ["google", "GEMINI_API_KEY", ""],
];

async function main() {
  for (const [id, name, prefix] of KEYS) {
    const raw = process.env[name];
    if (!raw) continue;
    const cleaned = cleanSecret(name);
    const fixed = raw !== cleaned ? " (extra spaces, quotes or a NAME= prefix were removed)" : "";
    console.log(`${name}: ${describeKey(cleaned, prefix)}${fixed}`);
    for (const other of [`${id.toUpperCase()}_AUTH_TOKEN`, `${id.toUpperCase()}_BASE_URL`]) {
      if (process.env[other]) console.log(`  note: ${other} is also set in this environment; Clerra ignores it.`);
    }
  }
  console.log("");

  const providers = configuredProviders();
  if (providers.length === 0) {
    console.log("No models configured: set an API key and a model name for at least one provider.");
    return;
  }
  // A tiny white image, so the check uses the same path as a real receipt.
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#ffffff" } }).png().toBuffer();
  const file = { name: "check.png", mimeType: "image/png" as const, base64: png.toString("base64") };
  for (const p of providers) {
    try {
      await p.call(file, "Reply with the word OK.", [{ role: "user", text: "Reply with the word OK." }]);
      console.log(`✓ ${p.id} (${p.model}): key and model work`);
    } catch (e) {
      const msg = (e as Error).message;
      const hint = /401|auth|invalid.*(key|token)/i.test(msg)
        ? "The key was rejected. Create a new key in the provider's console, paste it into Secrets with nothing around it, then restart."
        : /404|not.found|model/i.test(msg)
          ? "The model name may be wrong. Copy it exactly from the provider's model list."
          : /429|rate|quota|credit|billing/i.test(msg)
            ? "Out of credit or over a limit. Check billing in the provider's console."
            : "";
      console.log(`✗ ${p.id} (${p.model}): ${msg}${hint ? `\n  ${hint}` : ""}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
