"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { changeField, confirmBill } from "@/app/app/statement/actions";
import type { FieldChange } from "@/lib/documents";

type Kind = "text" | "date" | "money" | "account" | "choice";
type Field = FieldChange["field"];

/**
 * A statement value the business can change in place (POR-05). Click (or Enter) to edit, Enter or
 * leaving the box saves, Escape cancels. A value in red can be confirmed as it is with ✓.
 */
export function Cell({
  id, field, line, fieldKey, kind, value, display, flag = false, editable, label, noDateAllowed = false, missing = "Missing", listId,
}: {
  id: string; field: Field; line?: number; fieldKey?: string; kind: Kind; value: string | number | null; display: string | null;
  flag?: boolean; editable: boolean; label: string; noDateAllowed?: boolean; missing?: string;
  /** For a choice: the datalist of allowed values. */
  listId?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => setShown(null), [display, flag]);
  useEffect(() => { if (editing) { input.current?.focus(); input.current?.select?.(); } }, [editing]);

  const send = (change: Omit<FieldChange, "field" | "line">, optimistic: string | null) =>
    start(async () => {
      setError(null);
      setShown(optimistic);
      const r = await changeField(id, { field, line, key: fieldKey, ...change });
      if ("error" in r) { setError(r.error); setShown(null); }
      router.refresh();
    });

  const open = () => {
    if (!editable || pending) return;
    done.current = false;
    setDraft(value === null ? "" : kind === "money" ? Number(value).toFixed(2) : String(value));
    setError(null);
    setEditing(true);
  };
  const save = () => {
    if (done.current) return;
    done.current = true;
    setEditing(false);
    const before = value === null ? "" : kind === "money" ? Number(value).toFixed(2) : String(value);
    if (draft.trim() === before.trim()) return;
    const v = draft.trim() === "" ? null : draft;
    send({ value: v }, v === null ? null : kind === "date" ? fmtDate(v) : kind === "money" ? fmtMoney(v) : v.trim());
  };
  const cancel = () => { done.current = true; setEditing(false); };

  if (editing) {
    return (
      <span className="cell-edit">
        <input
          ref={input}
          type={kind === "date" ? "date" : "text"}
          inputMode={kind === "money" ? "decimal" : undefined}
          list={kind === "account" ? "account-list" : kind === "choice" ? listId : undefined}
          aria-label={label}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); save(); }
            if (e.key === "Escape") { e.preventDefault(); cancel(); }
          }}
          className={kind === "money" ? "r" : undefined}
        />
        {noDateAllowed && (
          <button type="button" className="cell-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => { done.current = true; setEditing(false); send({ noDate: true }, "No date"); }}>
            No date
          </button>
        )}
      </span>
    );
  }

  const text = shown ?? display;
  const empty = text === null || text === "";
  const red = flag && shown === null;
  const canConfirm = red && editable && !empty && !pending;
  return (
    <span className={`cell${pending ? " saving" : ""}`}>
      {editable ? (
        <button type="button" className={`cell-btn${red ? " attn" : ""}${empty && red ? " missing" : ""}`} onClick={open} aria-label={`${label}: ${empty ? (red ? missing : "empty") : text}. Change`} title="Change">
          {empty ? (red ? missing : <span className="muted">Add</span>) : text}
        </button>
      ) : empty ? (
        red ? <span className="attn missing">{missing}</span> : <span className="muted">–</span>
      ) : (
        <span className={red ? "attn" : undefined}>{text}</span>
      )}
      {canConfirm && (
        <button type="button" className="cell-ok" onClick={() => send({}, display)} aria-label={`${label} ${text} is right`} title="This is right">✓</button>
      )}
      {error && <span className="cell-error" role="alert">{error}</span>}
    </span>
  );
}

/** Everything on a bill looks right: clears what's in red for that bill. */
export function ConfirmBill({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="btn btn-quiet cell-confirm"
        disabled={pending}
        onClick={() => start(async () => { const r = await confirmBill(id); if ("error" in r) setError(r.error); router.refresh(); })}
      >
        {pending ? "Saving…" : "All correct"}
      </button>
      {error && <span className="cell-error" role="alert">{error}</span>}
    </>
  );
}

function fmtDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
function fmtMoney(v: string) {
  const n = Number(v.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v;
}
