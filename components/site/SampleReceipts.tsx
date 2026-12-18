"use client";

import { useState } from "react";

const SAMPLES = {
  restaurant: { label: "Restaurant", store: "ISLAND PRODUCE", place: "Bay Street, Bridgetown", lines: [["Tomatoes", "3", "$30.00"], ["Onions", "2", "$10.00"]], vat: "$7.00", total: "$47.00" },
  retail: { label: "Retail", store: "HARBOUR WHOLESALE", place: "Spring Garden, St Michael", lines: [["Notebooks", "10", "$40.00"], ["Pens (box)", "4", "$20.00"]], vat: "$10.50", total: "$70.50" },
  trades: { label: "Trades", store: "CORAL HARDWARE", place: "Wildey, St Michael", lines: [["Plywood sheet", "4", "$180.00"], ["Screws (box)", "2", "$25.00"]], vat: "$35.88", total: "$240.88" },
} as const;
type Key = keyof typeof SAMPLES;

/** Fictional sample receipts and how they'd look in an import file. */
export function SampleReceipts() {
  const [key, setKey] = useState<Key>("restaurant");
  const s = SAMPLES[key];
  return (
    <div className="site-sample">
      <div className="site-sample-left">
        <h2 className="site-h2">Try a sample receipt</h2>
        <div role="tablist" aria-label="Sample type" className="site-tabs">
          {(Object.keys(SAMPLES) as Key[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={k === key} aria-controls="sample-panel" className={k === key ? "on" : ""} onClick={() => setKey(k)}>
              {SAMPLES[k].label}
            </button>
          ))}
        </div>
        <div className="site-paper">
          <div className="site-paper-store">{s.store}</div>
          <div className="site-paper-place">{s.place}</div>
          <div className="site-paper-lines">
            {s.lines.map(([item, , amt]) => <div key={item} className="num row"><span>{item}</span><span>{amt}</span></div>)}
            <div className="num row"><span>VAT</span><span>{s.vat}</span></div>
          </div>
          <div className="num row site-paper-total"><span>Total</span><span>{s.total}</span></div>
        </div>
      </div>
      <div className="site-preview" id="sample-panel" role="tabpanel">
        <h3>Import preview</h3>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead><tr><th scope="col">Item</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Amount</th></tr></thead>
            <tbody>
              {s.lines.map(([item, qty, amt]) => <tr key={item}><td>{item}</td><td className="r num">{qty}</td><td className="r num">{amt}</td></tr>)}
              <tr><td>VAT</td><td className="r">–</td><td className="r num">{s.vat}</td></tr>
              <tr className="total"><td>Total</td><td /><td className="r num">{s.total}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="site-ready">✓ Ready to import</div>
        <p className="site-note">Sample data. Your file follows your bookkeeper&rsquo;s import layout.</p>
      </div>
    </div>
  );
}
