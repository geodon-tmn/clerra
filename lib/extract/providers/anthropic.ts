import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam, ContentBlockParam } from "@anthropic-ai/sdk/resources/messages/messages";
import { isTextFile, type Provider, type PreparedFile, type Message } from "./types";
import { priceFromEnv } from "./price";
import { cleanSecret } from "./env";

export function anthropicProvider(): Provider | null {
  const apiKey = cleanSecret("ANTHROPIC_API_KEY");
  const model = cleanSecret("ANTHROPIC_MODEL");
  if (!apiKey || !model) return null;
  // Explicit key and address, so other Anthropic variables in the environment can't interfere.
  const client = new Anthropic({ apiKey, baseURL: "https://api.anthropic.com" });

  return {
    id: "anthropic",
    model,
    price: priceFromEnv("ANTHROPIC"),
    async call(file: PreparedFile, system: string, turns: Message[]) {
      const fileBlock: ContentBlockParam = isTextFile(file)
        ? { type: "text", text: `Spreadsheet "${file.name}":\n${file.text}` }
        : file.mimeType === "application/pdf"
          ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: file.base64 } }
          : { type: "image", source: { type: "base64", media_type: file.mimeType, data: file.base64 } };

      const messages: MessageParam[] = turns.map((t, i) => ({
        role: t.role,
        content: i === 0 ? [fileBlock, { type: "text", text: t.text }] : t.text,
      }));

      // Long receipts with many lines need room: a reply cut off mid-way can't be used.
      const res = await client.messages.create({ model, max_tokens: 16000, system, messages });
      const text = res.content
        .map((b) => (b.type === "text" ? b.text : ""))
        .join("");
      return { text, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens, cutOff: res.stop_reason === "max_tokens" };
    },
  };
}
