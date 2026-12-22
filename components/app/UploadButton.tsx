"use client";

import { useEffect, useRef, useState } from "react";
import { Uploader } from "./Uploader";

/** "Upload documents" in the top bar: opens the uploader over any page. */
export function UploadButton({ disabled, clientId, forName }: { disabled?: boolean; clientId?: string; forName?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" className="btn btn-primary upload-btn" onClick={() => setOpen(true)} aria-label="Upload documents">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        <span className="label">Upload documents</span>
      </button>
      <dialog ref={dialog} className="upload-dialog" onClose={() => setOpen(false)} aria-labelledby="upload-dialog-h">
        <div className="row-between">
          <h2 id="upload-dialog-h" style={{ margin: 0 }}>{forName ? `Upload for ${forName}` : "Upload documents"}</h2>
          <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </div>
        {disabled ? (
          <p className="notice notice-warn" style={{ margin: 0 }}>Your account isn&rsquo;t active yet, so documents can&rsquo;t be sent.</p>
        ) : (
          <div className="dialog-drop">
            {open && (
              <Uploader
                light
                clientId={clientId}
                onFinished={(sent, failed) => {
                  // Everything sent: close by itself. Anything that failed stays open to try again.
                  if (sent) setToast(`${sent} ${sent === 1 ? "document" : "documents"} sent. ${sent === 1 ? "It shows" : "They show"} as Processing until read.`);
                  if (!failed) setTimeout(() => setOpen(false), 600);
                }}
              />
            )}
          </div>
        )}
      </dialog>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
