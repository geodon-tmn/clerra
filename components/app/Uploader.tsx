"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const ACCEPT = ".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,.csv,.xlsx,image/*,application/pdf";
const MAX = 20 * 1024 * 1024;
const PARALLEL = 3;

type Item = {
  key: string;
  file: File;
  progress: number;
  state: "waiting" | "uploading" | "received" | "reading" | "checking" | "failed" | "error";
  message?: string;
  id?: string;
  duplicate?: boolean;
  label?: string;
};

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const LABEL: Record<Item["state"], string> = {
  waiting: "Waiting",
  uploading: "Uploading",
  received: "Received",
  reading: "Reading",
  checking: "Added to your receipts",
  failed: "Added. We couldn't read it, so we'll fill it in",
  error: "Not sent",
};

function upload(file: File, onProgress: (p: number) => void, clientId?: string): Promise<{ ok: boolean; body: { document?: { id: string; status: Item["state"]; duplicate: boolean }; error?: string } }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, body: body as never });
    };
    xhr.onerror = () => resolve({ ok: false, body: { error: "No connection. Check your internet and try again." } });
    const form = new FormData();
    form.append("file", file);
    if (clientId) form.append("clientId", clientId);
    xhr.send(form);
  });
}

/**
 * Send receipts from the customer app (CAP-04): drag and drop on a computer, the camera or the
 * file picker on a phone, several files at once, up to 20 MB each. Shows each file's progress,
 * then follows it while it's read.
 */
export function Uploader({ disabled, light, clientId, openLinks = true }: { disabled?: boolean; light?: boolean; clientId?: string; openLinks?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const running = useRef(0);
  const queue = useRef<Item[]>([]);

  const patch = useCallback((key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x))), []);

  const next = useCallback(() => {
    while (running.current < PARALLEL && queue.current.length) {
      const it = queue.current.shift()!;
      running.current++;
      patch(it.key, { state: "uploading" });
      upload(it.file, (p) => patch(it.key, { progress: p }), clientId).then(({ ok, body }) => {
        running.current--;
        if (ok && body.document) patch(it.key, { state: body.document.status, id: body.document.id, progress: 1, duplicate: body.document.duplicate });
        else patch(it.key, { state: "error", message: body.error ?? "Couldn't send this file. Try again." });
        if (running.current === 0 && queue.current.length === 0) router.refresh();
        next();
      });
    }
  }, [patch, router, clientId]);

  const add = useCallback(
    (files: FileList | File[]) => {
      const fresh: Item[] = Array.from(files).map((file, i) => {
        const key = `${Date.now()}-${i}-${file.name}`;
        if (file.size > MAX) return { key, file, progress: 0, state: "error", message: "Larger than 20 MB." };
        if (file.size === 0) return { key, file, progress: 0, state: "error", message: "The file is empty." };
        return { key, file, progress: 0, state: "waiting" };
      });
      setItems((xs) => [...fresh, ...xs]);
      queue.current.push(...fresh.filter((f) => f.state === "waiting"));
      next();
    },
    [next],
  );

  // Follow files while they're read.
  const pending = items.filter((i) => i.id && (i.state === "received" || i.state === "reading")).map((i) => i.id!);
  const pendingKey = pending.join(",");
  useEffect(() => {
    if (!pendingKey) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/documents?ids=${pendingKey}${clientId ? `&clientId=${encodeURIComponent(clientId)}` : ""}`, { cache: "no-store" });
        const { documents } = (await res.json()) as { documents: { id: string; status: Item["state"]; duplicate: boolean; label: string }[] };
        if (stop) return;
        setItems((xs) =>
          xs.map((x) => {
            const d = documents.find((d) => d.id === x.id);
            return d && d.status !== x.state ? { ...x, state: d.status, duplicate: d.duplicate, label: d.label } : x;
          }),
        );
        if (documents.some((d) => d.status !== "received" && d.status !== "reading")) router.refresh();
      } catch {}
    };
    const t = setInterval(tick, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [pendingKey, router]);

  const retry = (key: string) => {
    const it = items.find((i) => i.key === key);
    if (!it || it.file.size > MAX || it.file.size === 0) return;
    patch(key, { state: "waiting", message: undefined, progress: 0 });
    queue.current.push({ ...it, state: "waiting" });
    next();
  };

  return (
    <div className={`uploader${light ? " light" : ""}`}>
      <div
        className={`dropzone${over ? " over" : ""}${disabled ? " disabled" : ""}`}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled && e.dataTransfer.files.length) add(e.dataTransfer.files);
        }}
      >
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
        <p className="dz-desktop">Drop files here, or</p>
        <div className="dz-buttons">
          <button type="button" className="btn btn-light dz-mobile" disabled={disabled} onClick={() => camera.current?.click()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
            Take a photo
          </button>
          <button type="button" className="btn btn-light" disabled={disabled} onClick={() => pick.current?.click()}>
            {light ? "Browse files" : "Choose files"}
          </button>
        </div>
        <p className="dz-hint">Photos, PDFs, or CSV and Excel invoices. Up to 20 MB each.</p>
        {light && <p className="dz-hint">Several at once is fine.</p>}
        <input ref={pick} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { if (e.target.files?.length) add(e.target.files); e.target.value = ""; }} />
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { if (e.target.files?.length) add(e.target.files); e.target.value = ""; }} />
      </div>

      {items.length > 0 && (
        <ul className="upload-list" aria-live="polite">
          {items.map((it) => (
            <li key={it.key} className={`upload-item state-${it.state}`}>
              <div className="ui-top">
                <span className="ui-name">{it.file.name}</span>
                <span className="ui-size">{size(it.file.size)}</span>
              </div>
              {it.state === "uploading" || it.state === "waiting" ? (
                <div className="ui-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(it.progress * 100)} aria-label={`Uploading ${it.file.name}`}>
                  <span style={{ width: `${Math.round(it.progress * 100)}%` }} />
                </div>
              ) : null}
              <div className="ui-status">
                {it.state === "error" ? (
                  <>
                    <span>{it.message}</span>
                    {it.file.size > 0 && it.file.size <= MAX && <button type="button" className="btn btn-quiet" onClick={() => retry(it.key)}>Try again</button>}
                  </>
                ) : (
                  <>
                    <span>{it.state === "uploading" ? `Uploading ${Math.round(it.progress * 100)}%` : it.state === "checking" && it.label === "Needs attention" ? "Added. It needs attention" : LABEL[it.state]}</span>
                    {it.duplicate && <span className="ui-dup">Looks like one you sent before</span>}
                    {it.id && openLinks && <a href={`/app/documents/${it.id}`}>Open</a>}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
