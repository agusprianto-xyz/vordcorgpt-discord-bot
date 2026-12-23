import test from "node:test";
import assert from "node:assert/strict";
import { formatDuration, splitMessage, truncate } from "../src/text.js";

test("teks pendek tidak dipecah, teks kosong menghasilkan array kosong", () => {
  assert.deepEqual(splitMessage("halo dunia"), ["halo dunia"]);
  assert.deepEqual(splitMessage("   \n "), []);
});

test("semua potongan <= batas dan tidak ada konten yang hilang", () => {
  const text = Array.from({ length: 400 }, (_, i) => `Baris nomor ${i} berisi kalimat percobaan.`).join("\n");
  const chunks = splitMessage(text, 1900);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.length <= 1900, `panjang ${c.length}`);
  assert.equal(chunks.join("\n").replace(/\s+/g, ""), text.replace(/\s+/g, ""));
});

test("satu kata tanpa spasi yang sangat panjang tetap terpecah", () => {
  const chunks = splitMessage("a".repeat(5000), 1900);
  for (const c of chunks) assert.ok(c.length <= 1900);
  assert.equal(chunks.join(""), "a".repeat(5000));
});

test("blok kode yang terpotong ditutup lalu dibuka lagi dengan bahasa yang sama", () => {
  const code = Array.from({ length: 300 }, (_, i) => `console.log(${i});`).join("\n");
  const chunks = splitMessage("Contoh:\n```js\n" + code + "\n```\nSelesai.", 1900);
  assert.ok(chunks.length > 1);
  for (const c of chunks) {
    assert.ok(c.length <= 1900);
    assert.equal((c.match(/```/g) ?? []).length % 2, 0, "fence harus seimbang di tiap potongan");
  }
  assert.ok(chunks[1]!.startsWith("```js\n"));
});

test("truncate merapikan spasi dan memberi penanda", () => {
  assert.equal(truncate("a   b\n c", 50), "a b c");
  assert.equal(truncate("x".repeat(20), 10), "xxxxxxxxx…");
});

test("formatDuration", () => {
  assert.equal(formatDuration(0), "0s");
  assert.equal(formatDuration(59), "59s");
  assert.equal(formatDuration(60), "1m");
  assert.equal(formatDuration(90), "1m 30s");
  assert.equal(formatDuration(3725), "1h 2m");
  assert.equal(formatDuration(90000), "1d 1h");
  assert.equal(formatDuration(-5), "0s");
});
