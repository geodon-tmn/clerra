import { anthropicProvider } from "./anthropic";
import { openaiProvider } from "./openai";
import { googleProvider } from "./google";
import { testProvider } from "./test-model";
import type { Provider } from "./types";

/** Every provider whose API key and model name are set in the environment. */
export function configuredProviders(): Provider[] {
  return [anthropicProvider(), openaiProvider(), googleProvider(), testProvider()].filter((p): p is Provider => p !== null);
}

export function providerById(id: string): Provider | undefined {
  return configuredProviders().find((p) => p.id === id);
}

export type { Provider } from "./types";
