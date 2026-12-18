import Link from "next/link";
import { BusinessFields, Notices } from "@/components/BusinessForm";
import { requireUser } from "@/lib/auth";
import { createBusiness } from "../actions";

export default async function NewBusiness({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireUser(["admin"]);
  const { error } = await searchParams;
  return (
    <>
      <Link href="/admin" className="small">← Businesses</Link>
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>Enrol a business</h1>
      <p className="muted" style={{ margin: 0 }}>Step 1 of 6: the business. Next you&rsquo;ll add its people, then import its supplier list, accounts and tax codes from its books.</p>
      <Notices error={error} />
      <form action={createBusiness} className="card form" style={{ maxWidth: 560 }}>
        <BusinessFields />
        <button type="submit" className="btn btn-primary">Create and continue</button>
      </form>
    </>
  );
}
