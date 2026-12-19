import sharp from "sharp";
import type { PreparedFile } from "./providers/types";
import { SHEET_TYPES, sheetToText } from "./sheet";

const MAX_SIDE = 2000;

export const ACCEPTED = [".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".pdf"];
/** Everything a business can upload: photos, PDFs and spreadsheet invoices (CAP-04). */
export const UPLOAD_ACCEPTED = [...ACCEPTED, ...Object.keys(SHEET_TYPES)];

/** The stored file type for an upload, or null if it isn't accepted. */
export function uploadMime(name: string): string | null {
  const ext = name.toLowerCase().slice(name.lastIndexOf("."));
  return mimeFromName(name) ?? SHEET_TYPES[ext] ?? null;
}

export function mimeFromName(name: string): string | null {
  const ext = name.toLowerCase().slice(name.lastIndexOf("."));
  return (
    {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".heic": "image/heic",
      ".heif": "image/heif",
      ".pdf": "application/pdf",
    } as Record<string, string>
  )[ext] ?? null;
}

/**
 * Turn an uploaded file into something every model accepts (CAP-01):
 * HEIC photos become JPEG, large images are resized, PDFs pass through.
 * The original file is kept separately and never changed (AUD-02).
 */
export async function prepareFile(name: string, bytes: Buffer): Promise<PreparedFile> {
  const ext = name.toLowerCase().slice(name.lastIndexOf("."));
  if (SHEET_TYPES[ext]) return { name, mimeType: "text/plain", text: await sheetToText(name, bytes) };
  const mime = mimeFromName(name);
  if (!mime) throw new Error(`Unsupported file type: ${name}`);
  if (mime === "application/pdf") return { name, mimeType: "application/pdf", base64: bytes.toString("base64") };

  let input = bytes;
  if (mime === "image/heic" || mime === "image/heif") {
    const { default: convert } = await import("heic-convert");
    const jpeg = await convert({ buffer: bytes, format: "JPEG", quality: 0.92 });
    input = Buffer.from(jpeg as ArrayBuffer);
  }

  const out = await sharp(input)
    .rotate() // respect the phone's orientation
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer();
  return { name, mimeType: "image/jpeg", base64: out.toString("base64") };
}
