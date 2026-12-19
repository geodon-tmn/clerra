import { NextResponse } from "next/server";
import sharp from "sharp";
import { getDb } from "@/db";
import { currentUser } from "@/lib/auth";
import { readOriginal } from "@/lib/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A JPEG preview of a photo, so HEIC photos from iPhones show in every browser. The original is untouched. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new NextResponse("Sign in.", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const found = await readOriginal(await getDb(), user, id);
  if (!found || !found.doc.mimeType.startsWith("image/")) return new NextResponse("No preview", { status: 404 });
  const width = Math.min(1600, Math.max(120, Number(new URL(req.url).searchParams.get("w")) || 1200));
  let input = found.bytes;
  if (/hei[cf]/.test(found.doc.mimeType)) {
    const { default: convert } = await import("heic-convert");
    input = Buffer.from((await convert({ buffer: found.bytes, format: "JPEG", quality: 0.85 })) as ArrayBuffer);
  }
  const jpeg = await sharp(input).rotate().resize({ width, height: width * 2, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  return new NextResponse(new Uint8Array(jpeg), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
}
