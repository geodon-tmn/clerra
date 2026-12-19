import Link from "next/link";
import type { Document } from "@/db/schema";
import { STATUS_WORDS } from "@/lib/documents";

const money = (d: Document) =>
  d.total === null ? null : `${d.currency && d.currency !== "BBD" ? d.currency : "BBD"} ${Number(d.total).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const dayLabel = (iso: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

const when = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "America/Barbados" });

function Thumb({ d }: { d: Document }) {
  if (d.mimeType.startsWith("image/")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="doc-thumb" src={`/api/documents/${d.id}/preview?w=160`} alt="" loading="lazy" />;
  }
  const label = d.mimeType === "application/pdf" ? "PDF" : d.mimeType === "text/csv" ? "CSV" : "XLSX";
  return <span className="doc-thumb doc-thumb-file" aria-hidden="true">{label}</span>;
}

/** Documents as a list: what was read (or the file name), when, and where it's up to. */
export function DocList({ docs }: { docs: Document[] }) {
  return (
    <ul className="doc-list">
      {docs.map((d) => {
        const s = STATUS_WORDS[d.status];
        return (
          <li key={d.id}>
            <Link href={`/app/receipts/${d.id}`} className="doc-row">
              <Thumb d={d} />
              <span className="doc-main">
                <span className="doc-title">{d.supplierName ?? d.fileName}</span>
                <span className="doc-sub">
                  {[dayLabel(d.docDate), d.supplierName ? null : "Sent " + when(d.createdAt)].filter(Boolean).join(" · ") || "Sent " + when(d.createdAt)}
                  {d.duplicateOf && <span className="doc-dup"> · Possible duplicate</span>}
                </span>
              </span>
              <span className="doc-amount num">{money(d) ?? ""}</span>
              <span className={`badge badge-${s.tone}`}>{s.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export { money };
