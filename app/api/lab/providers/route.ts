import { NextResponse } from "next/server";
import { userWithRole } from "@/lib/auth";
import { configuredProviders } from "@/lib/extract/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Which models are configured in Replit Secrets. */
export async function GET() {
  if (!(await userWithRole(["admin", "reviewer"]))) return NextResponse.json({ error: "Sign in as Clerra staff." }, { status: 401 });
  return NextResponse.json(configuredProviders().map((p) => ({ id: p.id, model: p.model })));
}
