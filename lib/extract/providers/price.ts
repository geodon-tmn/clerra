/**
 * Optional prices per million tokens, e.g. ANTHROPIC_PRICE_INPUT=3 and
 * ANTHROPIC_PRICE_OUTPUT=15. Copy them from each provider's pricing page.
 */
export function priceFromEnv(prefix: string) {
  const input = Number(process.env[`${prefix}_PRICE_INPUT`]);
  const output = Number(process.env[`${prefix}_PRICE_OUTPUT`]);
  if (!Number.isFinite(input) || !Number.isFinite(output) || input <= 0 || output <= 0) return undefined;
  return { input, output };
}

export function costUsd(price: { input: number; output: number } | undefined, inputTokens: number, outputTokens: number) {
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
