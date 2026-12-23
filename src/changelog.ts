import { readFile } from "node:fs/promises";

export interface ChangelogEntry {
  date: string;
  product: string;
  version?: string;
  changes: string[];
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** Memvalidasi isi changelog.json. Melempar Error berisi penjelasan yang bisa diperbaiki pemilik server. */
export function parseChangelog(raw: string): ChangelogEntry[] {
  const data: unknown = JSON.parse(raw.replace(/^\uFEFF/, ""));
  if (!Array.isArray(data)) throw new Error("changelog.json harus berupa array [ ... ]");

  const entries = data.map((item, i): ChangelogEntry => {
    const e = (item ?? {}) as Record<string, unknown>;
    const fail = (why: string): never => {
      throw new Error(`changelog.json entri ke-${i + 1}: ${why}`);
    };
    const date = typeof e.date === "string" ? e.date.trim() : "";
    if (!validDate(date)) fail('"date" harus tanggal valid format YYYY-MM-DD');
    const product = typeof e.product === "string" ? e.product.trim() : "";
    if (!product || product.length > 50) fail('"product" wajib diisi, maksimal 50 karakter');
    const version = typeof e.version === "string" ? e.version.trim() : "";
    if (version.length > 30) fail('"version" maksimal 30 karakter');
    const list = Array.isArray(e.changes) ? e.changes : [];
    const changes = list.map((c) => (typeof c === "string" ? c.trim() : "")).filter(Boolean);
    if (changes.length === 0 || changes.length !== list.length) fail('"changes" harus array teks yang tidak kosong');
    return version ? { date, product, version, changes } : { date, product, changes };
  });

  // Terbaru dulu; urutan file dipertahankan untuk tanggal yang sama.
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

/** File belum ada = belum ada entri. */
export async function loadChangelog(file: string): Promise<ChangelogEntry[]> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return raw.trim() ? parseChangelog(raw) : [];
}
