import { GoogleGenAI, type Content } from "@google/genai";
import { isTextFile, type Provider, type PreparedFile, type Message } from "./types";
import { priceFromEnv } from "./price";
import { cleanSecret } from "./env";

export function googleProvider(): Provider | null {
  const apiKey = cleanSecret("GEMINI_API_KEY");
  const model = cleanSecret("GEMINI_MODEL");
  if (!apiKey || !model) return null;
  const ai = new GoogleGenAI({ apiKey });

  return {
    id: "google",
    model,
    price: priceFromEnv("GEMINI"),
    async call(file: PreparedFile, system: string, turns: Message[]) {
      const contents: Content[] = turns.map((t, i) => ({
        role: t.role === "assistant" ? "model" : "user",
        parts:
          i === 0
            ? [isTextFile(file) ? { text: `Spreadsheet "${file.name}":\n${file.text}` } : { inlineData: { mimeType: file.mimeType, data: file.base64 } }, { text: t.text }]
            : [{ text: t.text }],
      }));
      const res = await ai.models.generateContent({
        model,
        contents,
        config: { systemInstruction: system, responseMimeType: "application/json" },
      });
      return {
        text: res.text ?? "",
        inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0,
      };
    },
  };
}
