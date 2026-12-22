import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { currentUser } from "@/lib/auth";
import { Forbidden } from "@/lib/clients";
import { acceptUpload, entryStatus, listDocuments, MAX_UPLOAD_BYTES, UploadError, documentsByIds } from "@/lib/documents";
import { enqueue, resumeWaiting } from "@/lib/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const brief = (d: Awaited<ReturnType<typeof listDocuments>>[number]) => ({
  id: d.id,
  fileName: d.fileName,
  status: d.status,
  supplierName: d.supplierName,
  docDate: d.docDate,
  total: d.total,
  currency: d.currency,
  duplicate: d.duplicateOf !== null,
  label: entryStatus(d).label,
  createdAt: d.createdAt,
});

/** Upload one file from the customer app (CAP-04). The app sends several files one request each. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user || (user.role !== "owner" && user.role !== "staff" && user.role !== "admin")) return NextResponse.json({ error: "Sign in to upload." }, { status: 401 });
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 1024 * 1024) return NextResponse.json({ error: "That file is larger than 20 MB." }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "The upload didn't come through. Try again." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file was sent." }, { status: 400 });
  try {
    const db = await getDb();
    const forClient = typeof form.get("clientId") === "string" ? String(form.get("clientId")) : undefined;
    const doc = await acceptUpload(db, user, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) }, "upload", forClient);
    enqueue(doc.id);
    void resumeWaiting().catch(() => {});
    return NextResponse.json({ document: brief(doc) }, { status: 201 });
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof Forbidden) return NextResponse.json({ error: "You can't upload to this account." }, { status: 403 });
    console.error("[upload] failed:", (e as Error).message);
    return NextResponse.json({ error: "Something went wrong saving the file. Try again." }, { status: 500 });
  }
}

/** The signed-in person's recent documents, for live status on the upload screen. */
export async function GET(req: Request) {
  const user = await currentUser();
  const url = new URL(req.url);
  // Admins following uploads they sent for a business name it; everyone else sees their own business.
  const clientId = user?.role === "admin" ? url.searchParams.get("clientId") : user?.clientId;
  if (!user || !clientId) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const ids = url.searchParams.get("ids")?.split(",").filter(Boolean);
  const db = await getDb();
  let rows;
  try {
    rows = ids ? await documentsByIds(db, user, clientId, ids) : await listDocuments(db, user, clientId, 20);
  } catch {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }
  return NextResponse.json({ documents: rows.map(brief) });
}
