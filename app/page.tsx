import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { homeFor } from "@/lib/auth/core";

export const dynamic = "force-dynamic";

/** The public website arrives in milestone 6; for now the root sends people to sign in or home. */
export default async function Home() {
  const user = await currentUser();
  redirect(user ? homeFor(user.role) : "/signin");
}
