import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Where original documents are kept (CAP-05). Files are written once and never changed or
 * overwritten (AUD-02).
 *
 * - With OBJECT_STORAGE_BUCKET_ID set (a Replit Object Storage bucket), files go there. Use this
 *   for real clients: it survives redeploys.
 * - Otherwise files go to data/files on the server's disk, which is fine for testing.
 */
export interface FileStore {
  readonly kind: "object-storage" | "disk";
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Permanently remove a file, for erasure only (WEB-05). A key that isn't there is fine. */
  remove(key: string): Promise<void>;
}

export const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

class DiskStore implements FileStore {
  readonly kind = "disk" as const;
  constructor(private root: string) {}
  private file(key: string) {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Bad file key");
    return full;
  }
  async put(key: string, bytes: Buffer) {
    const file = this.file(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    // "wx" fails if the file exists: originals are never overwritten.
    await fs.writeFile(file, bytes, { flag: "wx" });
  }
  async get(key: string) {
    return fs.readFile(this.file(key));
  }
  async remove(key: string) {
    await fs.rm(this.file(key), { force: true });
  }
}

class ReplitStore implements FileStore {
  readonly kind = "object-storage" as const;
  private client: Promise<import("@replit/object-storage").Client>;
  constructor(bucketId: string) {
    this.client = import("@replit/object-storage").then(({ Client }) => new Client({ bucketId }));
  }
  async put(key: string, bytes: Buffer) {
    const c = await this.client;
    const exists = await c.exists(key);
    if (exists.ok && exists.value) throw new Error("A file with that key already exists");
    const res = await c.uploadFromBytes(key, bytes);
    if (!res.ok) throw new Error(`Object Storage upload failed: ${res.error.message}`);
  }
  async get(key: string) {
    const res = await (await this.client).downloadAsBytes(key);
    if (!res.ok) throw new Error(`Object Storage download failed: ${res.error.message}`);
    return res.value[0];
  }
  async remove(key: string) {
    const c = await this.client;
    const exists = await c.exists(key);
    if (!exists.ok || !exists.value) return;
    const res = await c.delete(key);
    if (!res.ok) throw new Error(`Object Storage delete failed: ${res.error.message}`);
  }
}

let store: FileStore | undefined;

export function fileStore(): FileStore {
  if (!store) {
    const bucket = process.env.OBJECT_STORAGE_BUCKET_ID?.trim();
    store = bucket
      ? new ReplitStore(bucket)
      : new DiskStore(process.env.CLERRA_FILES_DIR ?? path.join(process.cwd(), "data", "files"));
  }
  return store;
}

/** Use a given store (tests). */
export function setFileStore(s: FileStore) {
  store = s;
}

/** A store in memory, for tests. */
export function memoryStore(): FileStore {
  const m = new Map<string, Buffer>();
  return {
    kind: "disk",
    async put(key, bytes) {
      if (m.has(key)) throw new Error("A file with that key already exists");
      m.set(key, Buffer.from(bytes));
    },
    async get(key) {
      const b = m.get(key);
      if (!b) throw new Error("Not found");
      return Buffer.from(b);
    },
    async remove(key) {
      m.delete(key);
    },
  };
}
