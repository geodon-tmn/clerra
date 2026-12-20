import { redirect } from "next/navigation";

/** Receipts became Documents. */
export default async function Receipts({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const q = new URLSearchParams(await searchParams).toString();
  redirect(`/app/documents${q ? `?${q}` : ""}`);
}
