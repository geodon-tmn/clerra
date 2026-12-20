import { redirect } from "next/navigation";

/** Receipts became Documents. */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/app/documents/${(await params).id}`);
}
