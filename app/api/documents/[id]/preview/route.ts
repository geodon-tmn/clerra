import { NextResponse } from "next/server";
import sharp from "sharp";
import { getDb } from "@/db";
import { currentUser } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { fileStore } from "@/lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Two sizes: thumbnails in lists, and the large view on a document's page. */
const sizeFor = (w: number) => (w <= 320 ? 320 : 1400);

/**
 * A JPEG preview of a photo, so HEIC photos from iPhones show in every browser. Each size is made
 * once and kept alongside the original (which is never changed, AUD-02), so lists of thumbnails
 * don't reread and shrink full photos on every visit (NFR-01).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new NextResponse("Sign in.", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const doc = await getDocument(await getDb(), user, id);
  if (!doc || !doc.mimeType.startsWith("image/")) return new NextResponse("No preview", { status: 404 });
  const width = sizeFor(Number(new URL(req.url).searchParams.get("w")) || 1200);
  const key = `previews/${doc.id}-${width}.jpg`;
  const store = fileStore();
  let jpeg: Buffer | null = null;
  try {
    jpeg = await store.get(key);
  } catch {
    jpeg = null;
  }
  if (!jpeg?.length) {
    let input = await store.get(doc.storageKey);
    if (/hei[cf]/.test(doc.mimeType)) {
      const { heicToJpeg } = await import("@/lib/heic");
      input = await heicToJpeg(input, 0.85);
    }
    jpeg = await sharp(input).rotate().resize({ width, height: width * 2, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    await store.put(key, jpeg).catch(() => {}); // a preview that can't be kept is made again next time
  }
  return new NextResponse(new Uint8Array(jpeg), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=604800, immutable" },
  });
}
