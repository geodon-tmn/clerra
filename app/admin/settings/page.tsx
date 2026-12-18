import { getDb } from "@/db";
import { Notices } from "@/components/BusinessForm";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/clients";
import { saveSettings } from "./actions";

/** Service-wide settings (ADM-05). */
export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireUser(["admin"]);
  const q = await searchParams;
  const s = await getSettings(await getDb());
  return (
    <>
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>Settings</h1>
      <Notices ok={q.ok} error={q.error} />
      <form action={saveSettings} className="card form" style={{ maxWidth: 560 }}>
        <label>
          Standard VAT rate (%)
          <input name="vatRatePercent" type="number" step="0.1" min="0" max="50" required defaultValue={(Number(s.vatRate) * 100).toFixed(1)} inputMode="decimal" />
          <span className="hint">Used to check VAT and to work it out when a bill doesn&rsquo;t print it.</span>
        </label>
        <label>
          Review threshold
          <input name="confidenceThreshold" type="number" step="0.01" min="0.5" max="0.99" required defaultValue={Number(s.confidenceThreshold).toFixed(2)} inputMode="decimal" />
          <span className="hint">Fields read with less confidence than this are flagged for a person to check.</span>
        </label>
        <label>
          Duplicate window (days)
          <input name="duplicateWindowDays" type="number" min="0" max="30" required defaultValue={s.duplicateWindowDays} inputMode="numeric" />
          <span className="hint">Bills from the same supplier with the same total this close together are flagged as possible duplicates.</span>
        </label>
        <label>
          Bills with no printed number
          <select name="billNumberRule" defaultValue={s.billNumberRule}>
            <option value="date_supplier">Make one from the date and supplier (e.g. 20261125-LAP)</option>
            <option value="date_only">Make one from the date only</option>
            <option value="leave_blank">Leave blank for the reviewer</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary">Save settings</button>
      </form>
    </>
  );
}
