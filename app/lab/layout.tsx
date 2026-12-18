import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** The extraction lab is for the Clerra team only. */
export default async function LabLayout({ children }: { children: React.ReactNode }) {
  await requireUser(["admin", "reviewer"]);
  return children;
}
