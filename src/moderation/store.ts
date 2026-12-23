import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface Warning {
  id: string;
  reason: string;
  /** ID moderator, atau "automod". */
  by: string;
  at: number;
}

type Data = Record<string, Warning[]>;

export interface WarningStore {
  list(userId: string): Promise<Warning[]>;
  add(userId: string, entry: Omit<Warning, "id">): Promise<Warning>;
  /** Tanpa `id` menghapus semua. Mengembalikan jumlah yang dihapus. */
  remove(userId: string, id?: string): Promise<number>;
}

const MAX_PER_USER = 50;

/** Penyimpanan peringatan di satu file JSON. Semua operasi diantrekan supaya tidak saling menimpa. */
export function createWarningStore(file: string): WarningStore {
  let cache: Data | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<Data> {
    if (cache) return cache;
    try {
      const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`isi ${file} tidak dikenali`);
      cache = parsed as Data;
    } catch (err) {
      // File rusak sengaja tidak ditimpa: lebih baik command gagal daripada riwayat hilang.
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      cache = {};
    }
    return cache;
  }

  async function save(data: Data): Promise<void> {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(data, null, 2));
    await rename(`${file}.tmp`, file);
    cache = data;
  }

  function serial<T>(job: () => Promise<T>): Promise<T> {
    const run = queue.then(job, job);
    queue = run.catch(() => undefined);
    return run;
  }

  return {
    list: (userId) => serial(async () => [...((await load())[userId] ?? [])]),
    add: (userId, entry) =>
      serial(async () => {
        const data = await load();
        const warning: Warning = { id: randomBytes(3).toString("hex"), ...entry };
        await save({ ...data, [userId]: [...(data[userId] ?? []), warning].slice(-MAX_PER_USER) });
        return warning;
      }),
    remove: (userId, id) =>
      serial(async () => {
        const data = await load();
        const current = data[userId] ?? [];
        const kept = id ? current.filter((w) => w.id !== id) : [];
        const removed = current.length - kept.length;
        if (removed > 0) {
          const next = { ...data, [userId]: kept };
          if (kept.length === 0) delete next[userId];
          await save(next);
        }
        return removed;
      }),
  };
}
