import { NextResponse } from "next/server";
import { userWithRole } from "@/lib/auth";
import { z } from "zod";
import { Answer } from "@/lib/extract/schema";
import { saveAnswer } from "@/lib/store";

export const runtime = "nodejs";

const Body = z.object({
  key: z.string().regex(/^[a-f0-9]{16}$/),
  fileName: z.string().min(1),
  answer: Answer,
});

/** Save the corrected values as this document's answer key. */
export async function POST(req: Request) {
  if (!(await userWithRole(["admin", "reviewer"]))) return NextResponse.json({ error: "Sign in as Clerra staff." }, { status: 401 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, { status: 400 });
  }
  const { key, fileName, answer } = parsed.data;
  await saveAnswer(key, fileName, answer);
  return NextResponse.json({ ok: true });
}
