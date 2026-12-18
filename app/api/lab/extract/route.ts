import { NextResponse } from "next/server";
import { userWithRole } from "@/lib/auth";
import { providerById } from "@/lib/extract/providers";
import { prepareFile, mimeFromName } from "@/lib/extract/prepare";
import { runExtraction } from "@/lib/extract/run";
import { toAnswerDraft } from "@/lib/extract/schema";
import { contentKey, loadAnswer, saveRun, saveUpload } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_BYTES = 20 * 1024 * 1024;

/** Upload one file and run it through the chosen models, in parallel. */
export async function POST(req: Request) {
  if (!(await userWithRole(["admin", "reviewer"]))) return NextResponse.json({ error: "Sign in as Clerra staff." }, { status: 401 });
  const form = await req.formData();
  const file = form.get("file");
  const ids = String(form.get("providers") ?? "").split(",").filter(Boolean);

  if (!(file instanceof File)) return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
  if (!mimeFromName(file.name)) return NextResponse.json({ error: "Use a JPG, PNG, WebP, HEIC or PDF file." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File is larger than 20 MB." }, { status: 400 });

  const providers = ids.map(providerById).filter((p) => p !== undefined);
  if (providers.length === 0) return NextResponse.json({ error: "Choose at least one configured model." }, { status: 400 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const key = contentKey(bytes);
  await saveUpload(key, file.name, bytes);

  let prepared;
  try {
    prepared = await prepareFile(file.name, bytes);
  } catch (e) {
    return NextResponse.json({ error: `Couldn't read the file: ${(e as Error).message}` }, { status: 400 });
  }

  const results = await Promise.all(providers.map((p) => runExtraction(p, prepared)));
  await Promise.all(results.map((r) => saveRun(key, { ...r, fileName: file.name })));

  const saved = await loadAnswer(key);
  const firstGood = results.find((r) => r.extraction);
  const draft = saved ?? (firstGood?.extraction ? toAnswerDraft(firstGood.extraction) : null);

  return NextResponse.json({ key, fileName: file.name, results, answer: draft, answerSaved: Boolean(saved) });
}
