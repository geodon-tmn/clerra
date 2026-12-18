/** A document ready to send to a model: images are JPEG/PNG/WebP, or a PDF. */
export type PreparedFile = {
  name: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  base64: string;
};

export type Message = { role: "user" | "assistant"; text: string };

export type ModelCall = {
  text: string;
  inputTokens: number;
  outputTokens: number;
};

export interface Provider {
  /** Short id used in the lab and scorecard, e.g. "anthropic". */
  id: string;
  /** Model name, from an environment variable. */
  model: string;
  /** Send the file once, then any follow-up turns (used for the EXT-03 retry). */
  call(file: PreparedFile, system: string, turns: Message[]): Promise<ModelCall>;
  /** Price per million tokens, if set in the environment, for cost reporting (NFR-11). */
  price?: { input: number; output: number };
}
