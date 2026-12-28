import { getDb } from "@/db";
import { appContext } from "@/lib/app";
import { learnedOverview, type LearnedSupplier } from "@/lib/documents";
import { SETTINGS } from "@/lib/settings";
import { BackLink } from "@/components/app/BackLink";
import { ForgetLessonButton } from "@/components/app/ForgetLessonButton";

const ORDER = { DMY: "Day first (DD/MM/YYYY)", MDY: "Month first (MM/DD/YYYY)" } as const;

function say(l: LearnedSupplier["lessons"][number]) {
  if (l.kind === "supplier_name") return { what: `Printed as “${l.printed}”`, means: `is ${l.corrected}` };
  if (l.kind === "wording") return { what: `“${l.printed}”`, means: `means ${l.corrected}` };
  const field = l.printed === "total" ? "Total" : l.printed === "subtotal" ? "Subtotal" : l.printed === "vat" ? "VAT" : `“${l.printed}”`;
  return { what: field, means: `read as ${l.readValue}, was ${l.corrected}: read carefully` };
}

/**
 * What Clerra has learned from the business's own corrections, by supplier (EXT-09). Only this
 * business's data, never shared with another. The owner can remove a correction.
 */
export default async function Learned() {
  const { user, client, acting } = await appContext();
  const suppliers = client ? await learnedOverview(await getDb(), user, client.id) : [];
  const canRemove = user.role === "owner" || acting;
  const trusted = suppliers.filter((s) => s.trusted).length;
  const lessons = suppliers.reduce((n, s) => n + s.lessons.length, 0);
  return (
    <>
      <header className="page-head">
        <div>
          <BackLink fallback="/app/settings" fallbackLabel="Settings" />
          <h1 className="page-title">What Clerra has learned</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            From your corrections, for your business only. {trusted} trusted supplier{trusted === 1 ? "" : "s"}, {lessons} correction{lessons === 1 ? "" : "s"} in use.
          </p>
          {!canRemove && lessons > 0 && <p className="muted small" style={{ margin: "4px 0 0" }}>Only the business’s owner can remove a correction.</p>}
        </div>
      </header>
      <section className="card learned-how" aria-label="How learning works">
        <ul className="learned-points">
          <li><strong>Corrections:</strong> when you change an item’s wording or a supplier’s name, Clerra uses it on that supplier’s next bills.</li>
          <li><strong>Trusted suppliers:</strong> after {SETTINGS.trustAfterBills} bills in a row that needed no changes, things Clerra reads fairly confidently stop being flagged. One correction resets it.</li>
          <li><strong>Dates and accounts:</strong> each supplier’s date order and usual account come from the bills you accepted.</li>
        </ul>
      </section>
      {suppliers.length === 0 ? (
        <section className="card"><p style={{ margin: 0 }}>Nothing yet. As you check and correct receipts, what Clerra learns will show here.</p></section>
      ) : (
        <div className="learned-list">
          {suppliers.map((s) => (
            <section key={s.name} className="card" aria-label={s.name}>
              <h2 className="card-title">
                {s.name}
                {s.trusted ? <span className="badge badge-ok">Trusted</span> : s.streak > 0 ? <span className="badge badge-muted">{s.streak} of {SETTINGS.trustAfterBills} clean bills</span> : null}
              </h2>
              {(s.dateOrder || s.account) && (
                <dl className="facts">
                  {s.dateOrder && <div><dt>Dates</dt><dd>{ORDER[s.dateOrder]}</dd></div>}
                  {s.account && <div><dt>Usual account</dt><dd style={{ wordBreak: "break-word" }}>{s.account}</dd></div>}
                </dl>
              )}
              {s.lessons.length > 0 && (
                <ul className="learned-lessons">
                  {s.lessons.map((l) => {
                    const t = say(l);
                    return (
                      <li key={l.id}>
                        <span className="learned-text">
                          <span className="learned-what">{t.what}</span> <span className="muted">{t.means}</span>
                          {l.times > 1 && <span className="muted small"> · corrected {l.times} times</span>}
                        </span>
                        {canRemove && <ForgetLessonButton id={l.id} label={`${t.what} ${t.means}`} />}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
