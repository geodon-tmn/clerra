/**
 * Convert an iPhone HEIC/HEIF photo to JPEG in a separate thread (NFR-01).
 *
 * heic-convert decodes in plain JavaScript and takes seconds per photo. Run on the main thread it
 * freezes the whole app (every page and every other request) until it finishes; in a worker
 * thread the app stays responsive. One conversion runs at a time to spare the CPU.
 */
import { Worker } from "node:worker_threads";

const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const convert = require("heic-convert");
convert({ buffer: Buffer.from(workerData.bytes), format: "JPEG", quality: workerData.quality })
  .then((out) => parentPort.postMessage({ ok: true, jpeg: Buffer.from(out) }))
  .catch((e) => parentPort.postMessage({ ok: false, error: String((e && e.message) || e) }));
`;

let chain: Promise<unknown> = Promise.resolve();

export function heicToJpeg(bytes: Buffer, quality = 0.9): Promise<Buffer> {
  const run = () =>
    new Promise<Buffer>((resolve, reject) => {
      const worker = new Worker(WORKER, { eval: true, workerData: { bytes, quality } });
      const timer = setTimeout(() => { void worker.terminate(); reject(new Error("HEIC conversion took too long.")); }, 120_000);
      worker.once("message", (m: { ok: boolean; jpeg?: Uint8Array; error?: string }) => {
        clearTimeout(timer);
        void worker.terminate();
        if (m.ok && m.jpeg) resolve(Buffer.from(m.jpeg));
        else reject(new Error(`Couldn't convert the HEIC photo: ${m.error ?? "unknown error"}`));
      });
      worker.once("error", (e) => { clearTimeout(timer); reject(e); });
    });
  const next = chain.then(run, run);
  chain = next.catch(() => undefined);
  return next;
}
