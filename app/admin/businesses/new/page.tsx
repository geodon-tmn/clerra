import Link from "next/link";
import { getDb } from "@/db";
import { BusinessFields, Notices } from "@/components/BusinessForm";
import { requireUser } from "@/lib/auth";
import { booksTypeFor, getLead } from "@/lib/leads";
import { createBusiness } from "../actions";

export default async function NewBusiness({ searchParams }: { searchParams: Promise<{ error?: string; lead?: string }> }) {
  const user = await requireUser(["admin"]);
  const { error, lead: leadId } = await searchParams;
  const lead = leadId && /^[0-9a-f-]{36}$/i.test(leadId) ? await getLead(await getDb(), user, leadId) : undefined;
  return (
    <>
      <Link href={lead ? "/admin/leads" : "/admin"} className="small">← {lead ? "Sign-ups" : "Businesses"}</Link>
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>Enrol a business</h1>
      <p className="muted" style={{ margin: 0 }}>Step 1 of 6: the business. Next you&rsquo;ll add its people, then import its supplier list, accounts and tax codes from its books.</p>
      {lead && (
        <div className="notice notice-ok" role="status">
          From {lead.contactName}&rsquo;s sign-up request. They&rsquo;ll be added as the owner when you continue.
        </div>
      )}
      <Notices error={error} />
      <form action={createBusiness} className="card form" style={{ maxWidth: 560 }}>
        {lead && <input type="hidden" name="leadId" value={lead.id} />}
        <BusinessFields defaults={lead ? { name: lead.businessName, booksType: booksTypeFor(lead.booksUsed) } : undefined} />
        <button type="submit" className="btn btn-primary">Create and continue</button>
      </form>
    </>
  );
}
