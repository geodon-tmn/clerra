"use client";

import { useEffect, useMemo, useState } from "react";
import type { Answer, Extraction } from "@/lib/extract/schema";
import type { RunResult } from "@/lib/extract/run";

type ProviderInfo = { id: string; model: string };
type ExtractResponse = { key: string; fileName: string; results: RunResult[]; answer: Answer | null; answerSaved: boolean };

const THRESHOLD = 0.85;
const SCALARS: { name: keyof Answer & keyof Extraction; label: string; kind: "text" | "number" | "date" | "status" }[] = [
  { name: "supplier", label: "Supplier", kind: "text" },
  { name: "date", label: "Date", kind: "date" },
  { name: "bill_no", label: "Bill no.", kind: "text" },
  { name: "currency", label: "Currency", kind: "text" },
  { name: "payment_status", label: "Paid?", kind: "status" },
  { name: "subtotal", label: "Subtotal", kind: "number" },
  { name: "vat", label: "VAT", kind: "number" },
  { name: "total", label: "Total", kind: "number" },
];

const emptyAnswer = (): Answer => ({
  supplier: null, date: null, bill_no: null, currency: "BBD", payment_status: null,
  subtotal: null, vat: null, total: null, lines: [], handwritten: false,
});

const num = (v: string) => (v.trim() === "" ? null : Number(v));
const money = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toFixed(2));

export default function LabPage() {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExtractResponse | null>(null);
  const [active, setActive] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [showDoc, setShowDoc] = useState(true);

  useEffect(() => {
    fetch("/api/lab/providers")
      .then((r) => r.json())
      .then((list: ProviderInfo[]) => {
        setProviders(list);
        setSelected(list.map((p) => p.id));
      })
      .catch(() => setError("Couldn't load the model list."));
  }, []);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const result = data?.results[active];
  const ext = result?.extraction ?? null;
  const isPdf = file?.name.toLowerCase().endsWith(".pdf");
  const isHeic = /\.(heic|heif)$/i.test(file?.name ?? "");

  async function run() {
    if (!file || selected.length === 0) return;
    setBusy(true);
    setError(null);
    setSavedMsg(null);
    setData(null);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("providers", selected.join(","));
      const res = await fetch("/api/lab/extract", { method: "POST", body });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Extraction failed.");
      setData(json);
      setActive(0);
      setAnswer(json.answer ?? emptyAnswer());
      if (json.answerSaved) setSavedMsg("This document already has a saved answer. It's loaded below.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!data || !answer) return;
    setSavedMsg(null);
    const res = await fetch("/api/lab/answers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: data.key, fileName: data.fileName, answer }),
    });
    const json = await res.json();
    if (!res.ok) setError(json.error ?? "Couldn't save.");
    else setSavedMsg("Saved as the answer key. This document is now part of the test set.");
  }

  function setScalar(name: keyof Answer, kind: string, raw: string) {
    if (!answer) return;
    const value = kind === "number" ? num(raw) : raw.trim() === "" ? null : raw;
    setAnswer({ ...answer, [name]: value });
  }

  function setLine(i: number, patch: Partial<Answer["lines"][number]>) {
    if (!answer) return;
    setAnswer({ ...answer, lines: answer.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  }

  const lineSum = useMemo(
    () => (answer ? answer.lines.reduce((s, l) => s + (l.amount ?? 0), 0) : 0),
    [answer],
  );

  return (
    <main className="lab">
      <header className="lab-head">
        <h1>Extraction lab</h1>
        <p>Upload a receipt, compare what each model reads, correct it, and save it as the answer key.</p>
      </header>

      <section className="card controls">
        <label className="field">
          <span>Receipt or bill</span>
          <input type="file" accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setData(null); setAnswer(null); }} />
        </label>
        <fieldset className="models">
          <legend>Models</legend>
          {providers.length === 0 && <p className="muted">No models configured. Add API keys and model names in Replit Secrets (see README).</p>}
          {providers.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={selected.includes(p.id)}
                onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((s) => s !== p.id))}
              />
              {p.id} <span className="muted">({p.model})</span>
            </label>
          ))}
        </fieldset>
        <button className="primary" onClick={run} disabled={!file || selected.length === 0 || busy}>
          {busy ? "Processing" : "Read receipt"}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {data && (
        <section className="card">
          <h2>Model comparison</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr><th>Model</th><th>Supplier</th><th>Date</th><th>Total</th><th>Lines</th><th>Flags</th><th>Time</th><th>Cost (USD)</th><th></th></tr>
              </thead>
              <tbody>
                {data.results.map((r, i) => (
                  <tr key={r.provider} className={i === active ? "selected" : ""}>
                    <td>{r.provider}<br /><span className="muted">{r.model}</span></td>
                    <td>{r.extraction?.supplier.value ?? "—"}</td>
                    <td>{r.extraction?.date.value ?? "—"}</td>
                    <td className="num">{money(r.extraction?.total.value)}</td>
                    <td className="num">{r.extraction?.lines.length ?? "—"}</td>
                    <td>{r.error ? <span className="error">{r.error}</span> : r.flags.length}</td>
                    <td className="num">{(r.ms / 1000).toFixed(1)}s</td>
                    <td className="num">{r.costUsd === null ? "—" : r.costUsd.toFixed(4)}</td>
                    <td><button onClick={() => setActive(i)} disabled={i === active}>Show</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data && answer && (
        <section className="review">
          <div className="card viewer">
            <div className="viewer-head">
              <h2>Document</h2>
              <button onClick={() => setShowDoc(!showDoc)} aria-expanded={showDoc}>{showDoc ? "Hide" : "Show"}</button>
            </div>
            {showDoc && preview && (isPdf ? (
              <object data={preview} type="application/pdf" aria-label="Uploaded PDF" className="doc" />
            ) : isHeic ? (
              <p className="muted">HEIC photos can't be previewed in most browsers. The models receive a JPEG copy.</p>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Uploaded receipt" className="doc" />
            ))}
          </div>

          <div className="card">
            <h2>Check and correct</h2>
            <p className="muted">
              Showing {result?.provider}&rsquo;s reading next to each field. Orange fields were read with low confidence. Edit anything wrong, then save.
            </p>

            {result && result.flags.length > 0 && (
              <ul className="flags">
                {result.flags.map((f, i) => <li key={i}>{f.message}</li>)}
              </ul>
            )}

            <div className="grid">
              {SCALARS.map(({ name, label, kind }) => {
                const f = ext ? (ext[name] as { value: unknown; confidence: number }) : null;
                const low = f ? f.confidence < THRESHOLD : false;
                const value = answer[name];
                return (
                  <label key={name} className={`field ${low ? "low" : ""}`}>
                    <span>{label}{f && <em className="muted"> · read “{String(f.value ?? "—")}” at {f.confidence.toFixed(2)}</em>}</span>
                    {kind === "status" ? (
                      <select value={(value as string) ?? ""} onChange={(e) => setScalar(name, kind, e.target.value)}>
                        <option value="">Unknown</option>
                        <option value="paid">Paid</option>
                        <option value="unpaid">Unpaid</option>
                      </select>
                    ) : (
                      <input
                        type={kind === "date" ? "date" : kind === "number" ? "number" : "text"}
                        step={kind === "number" ? "0.01" : undefined}
                        value={value === null || value === undefined ? "" : String(value)}
                        onChange={(e) => setScalar(name, kind, e.target.value)}
                      />
                    )}
                  </label>
                );
              })}
              <label className="check">
                <input type="checkbox" checked={Boolean(answer.handwritten)} onChange={(e) => setAnswer({ ...answer, handwritten: e.target.checked })} />
                Handwritten
              </label>
            </div>

            <h3>Line items</h3>
            <div className="scroll">
              <table className="lines">
                <thead>
                  <tr><th>Description</th><th>Qty</th><th>Amount</th><th>VAT code</th><th>VAT</th><th></th></tr>
                </thead>
                <tbody>
                  {answer.lines.map((l, i) => {
                    const low = ext?.lines[i] ? ext.lines[i].confidence < THRESHOLD : false;
                    return (
                      <tr key={i} className={low ? "low" : ""}>
                        <td><input aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} /></td>
                        <td><input aria-label={`Line ${i + 1} quantity`} type="number" step="any" value={l.quantity ?? ""} onChange={(e) => setLine(i, { quantity: num(e.target.value) })} /></td>
                        <td><input aria-label={`Line ${i + 1} amount`} type="number" step="0.01" value={l.amount ?? ""} onChange={(e) => setLine(i, { amount: num(e.target.value) })} /></td>
                        <td>
                          <select aria-label={`Line ${i + 1} VAT code`} value={l.tax_code ?? ""} onChange={(e) => setLine(i, { tax_code: (e.target.value || null) as Answer["lines"][number]["tax_code"] })}>
                            <option value="">Unknown</option>
                            <option value="NO_VAT">No VAT (0%)</option>
                            <option value="VAT_17_5">17.5%</option>
                            <option value="OTHER">Other</option>
                          </select>
                        </td>
                        <td><input aria-label={`Line ${i + 1} VAT amount`} type="number" step="0.01" value={l.tax_amount ?? ""} onChange={(e) => setLine(i, { tax_amount: num(e.target.value) })} /></td>
                        <td><button aria-label={`Remove line ${i + 1}`} onClick={() => setAnswer({ ...answer, lines: answer.lines.filter((_, j) => j !== i) })}>Remove</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="row">
              <button onClick={() => setAnswer({ ...answer, lines: [...answer.lines, { description: "", quantity: null, amount: null, tax_code: null, tax_amount: null }] })}>Add line</button>
              <span className="muted num">Lines add up to {lineSum.toFixed(2)} · total {money(answer.total)}</span>
            </div>

            <label className="field">
              <span>Note for the team (optional)</span>
              <input value={answer.note ?? ""} onChange={(e) => setAnswer({ ...answer, note: e.target.value || undefined })} placeholder="e.g. handwritten 7 read as 1" />
            </label>

            <div className="row">
              <button className="primary" onClick={save}>Save as answer key</button>
              {savedMsg && <span className="ok" role="status">{savedMsg}</span>}
            </div>

            {result && (
              <details>
                <summary>Raw model response ({result.attempts} attempt{result.attempts > 1 ? "s" : ""}, prompt {result.promptVersion})</summary>
                <pre>{result.raw.join("\n\n--- retry ---\n\n")}</pre>
              </details>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
