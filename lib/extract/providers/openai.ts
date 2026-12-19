import OpenAI from "openai";
import type { ResponseInputItem } from "openai/resources/responses/responses";
import { isTextFile, type Provider, type PreparedFile, type Message } from "./types";
import { priceFromEnv } from "./price";
import { cleanSecret } from "./env";

export function openaiProvider(): Provider | null {
  const apiKey = cleanSecret("OPENAI_API_KEY");
  const model = cleanSecret("OPENAI_MODEL");
  if (!apiKey || !model) return null;
  const client = new OpenAI({ apiKey, baseURL: "https://api.openai.com/v1" });

  return {
    id: "openai",
    model,
    price: priceFromEnv("OPENAI"),
    async call(file: PreparedFile, system: string, turns: Message[]) {
      const dataUrl = isTextFile(file) ? "" : `data:${file.mimeType};base64,${file.base64}`;
      const input: ResponseInputItem[] = turns.map((t, i) => {
        if (t.role === "assistant") return { role: "assistant", content: t.text };
        if (i > 0) return { role: "user", content: t.text };
        const fileItem = isTextFile(file)
          ? { type: "input_text" as const, text: `Spreadsheet "${file.name}":\n${file.text}` }
          : file.mimeType === "application/pdf"
            ? { type: "input_file" as const, filename: file.name, file_data: dataUrl }
            : { type: "input_image" as const, image_url: dataUrl, detail: "high" as const };
        return { role: "user", content: [fileItem, { type: "input_text" as const, text: t.text }] };
      });

      const res = await client.responses.create({ model, instructions: system, input });
      return {
        text: res.output_text,
        inputTokens: res.usage?.input_tokens ?? 0,
        outputTokens: res.usage?.output_tokens ?? 0,
      };
    },
  };
}
