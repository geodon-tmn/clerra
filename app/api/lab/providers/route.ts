import { NextResponse } from "next/server";
import { configuredProviders } from "@/lib/extract/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Which models are configured in Replit Secrets. */
export async function GET() {
  return NextResponse.json(configuredProviders().map((p) => ({ id: p.id, model: p.model })));
}
