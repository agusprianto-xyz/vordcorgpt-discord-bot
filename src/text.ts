const FENCE = "```";

/**
 * Memecah teks panjang jadi potongan <= limit karakter (batas pesan Discord 2000).
 * Pemecahan diutamakan di baris baru. Kalau jatuh di dalam blok kode, blok ditutup di potongan itu
 * dan dibuka lagi (dengan bahasa yang sama) di potongan berikutnya.
 */
export function splitMessage(text: string, limit = 1900): string[] {
  const clean = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let rest = clean;
  let reopen = "";

  while (rest.length > 0) {
    const room = limit - reopen.length - (FENCE.length + 1);
    if (reopen.length + rest.length <= limit) {
      chunks.push(reopen + rest);
      break;
    }

    let cut = rest.lastIndexOf("\n", room);
    if (cut < room * 0.4) cut = rest.lastIndexOf(" ", room);
    if (cut < room * 0.4) cut = room;

    const head = rest.slice(0, cut);
    rest = rest.slice(cut).replace(/^\n/, "");

    let piece = reopen + head;
    const fences = piece.match(/```/g) ?? [];
    if (fences.length % 2 === 1) {
      const lastOpen = piece.lastIndexOf(FENCE);
      const lang = (piece.slice(lastOpen + 3).split("\n")[0] ?? "").trim();
      piece += "\n" + FENCE;
      reopen = FENCE + lang + "\n";
    } else {
      reopen = "";
    }
    chunks.push(piece);
  }
  return chunks;
}

/** Memotong teks (spasi dirapikan jadi satu baris) ke panjang tertentu dengan penanda "…". */
export function truncate(text: string, max: number): string {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length <= max ? s : s.slice(0, Math.max(0, max - 1)) + "…";
}

/** 3725 -> "1h 2m", 90 -> "1m 30s", 59 -> "59s", 90000 -> "1d 1h". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (!d && !h && (sec || parts.length === 0)) parts.push(`${sec}s`);
  return parts.join(" ");
}
