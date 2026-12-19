import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { currentUser } from "@/lib/auth";
import { readOriginal } from "@/lib/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The original file, unchanged (CAP-05, POR-07). Only for people who can see its business. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new NextResponse("Sign in.", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const found = await readOriginal(await getDb(), user, id);
  if (!found) return new NextResponse("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  const safe = found.doc.fileName.replace(/[^\w .()-]/g, "_");
  return new NextResponse(new Uint8Array(found.bytes), {
    headers: {
      "content-type": found.doc.mimeType,
      "content-length": String(found.bytes.length),
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${safe}"`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
