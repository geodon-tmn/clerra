/** A document ready to send to a model: images are JPEG/PNG/WebP, or a PDF. */
export type PreparedFile =
  | { name: string; mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; base64: string }
  /** A spreadsheet invoice turned into text (CAP-07). */
  | { name: string; mimeType: "text/plain"; text: string };

export const isTextFile = (f: PreparedFile): f is Extract<PreparedFile, { mimeType: "text/plain" }> => f.mimeType === "text/plain";

export type Message = { role: "user" | "assistant"; text: string };

export type ModelCall = {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** The model stopped because it hit the reply length limit, so the reply is incomplete. */
  cutOff?: boolean;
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
