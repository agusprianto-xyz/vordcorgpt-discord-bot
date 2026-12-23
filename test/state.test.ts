import test from "node:test";
import assert from "node:assert/strict";
import { BotState } from "../src/state.js";

const cfg = { modelId: "gemini/gemini-3.6-flash", provider: "gemini" };

function make(maxConcurrent = 5) {
  const clock = { t: 1_000_000 };
  const state = new BotState({ maxConcurrent, now: () => clock.t });
  return { state, clock };
}

test("satu permintaan aktif per pengguna dan batas bersamaan", () => {
  const { state } = make(2);
  assert.deepEqual(state.tryAcquire("a"), { ok: true });
  assert.deepEqual(state.tryAcquire("a"), { ok: false, reason: "busy" });
  assert.deepEqual(state.tryAcquire("b"), { ok: true });
  assert.deepEqual(state.tryAcquire("c"), { ok: false, reason: "overloaded" });
  state.release("a");
  assert.deepEqual(state.tryAcquire("c"), { ok: true });
});

test("cooldown per grup dan per pengguna, bisa dibatalkan", () => {
  const { state, clock } = make();
  assert.equal(state.cooldownRemaining("ai", "a", 20_000), 0);
  state.markUsed("ai", "a");
  assert.equal(state.cooldownRemaining("ai", "a", 20_000), 20_000);
  assert.equal(state.cooldownRemaining("image", "a", 60_000), 0, "grup lain tidak terpengaruh");
  assert.equal(state.cooldownRemaining("ai", "b", 20_000), 0, "pengguna lain tidak terpengaruh");
  clock.t += 5_000;
  assert.equal(state.cooldownRemaining("ai", "a", 20_000), 15_000);
  state.clearUsed("ai", "a");
  assert.equal(state.cooldownRemaining("ai", "a", 20_000), 0);
});

test("model per pengguna dengan fallback ke default server", () => {
  const { state } = make();
  assert.equal(state.getModel("a", cfg).id, "gemini/gemini-3.6-flash");
  state.setModel("a", "llama-70b");
  assert.equal(state.getModel("a", cfg).provider, "groq");
  assert.equal(state.getModel("b", cfg).provider, "gemini");
  state.setModel("a", "default");
  assert.equal(state.getModel("a", cfg).provider, "gemini");
  state.setModel("a", "kunci-tidak-ada");
  assert.equal(state.getModel("a", cfg).key, "default", "kunci tak dikenal jatuh ke default");
});

test("riwayat dibatasi, selalu diawali pesan user, dan kedaluwarsa", () => {
  const { state, clock } = make();
  for (let i = 0; i < 5; i++) state.addExchange("a", `q${i}`, `a${i}`);
  const h = state.getHistory("a");
  assert.equal(h.length, 6);
  assert.equal(h[0]!.role, "user");
  assert.equal(h.at(-1)!.content, "a4");
  assert.equal(h[0]!.content, "q2");

  clock.t += 31 * 60_000;
  assert.deepEqual(state.getHistory("a"), []);
});

test("jawaban panjang disimpan terpotong, clearHistory melaporkan hasilnya", () => {
  const { state } = make();
  state.addExchange("a", "q", "x".repeat(5000));
  assert.equal(state.getHistory("a")[1]!.content.length, 1500);
  assert.equal(state.clearHistory("a"), true);
  assert.equal(state.clearHistory("a"), false);
});

test("sweep membuang data kedaluwarsa", () => {
  const { state, clock } = make();
  state.addExchange("a", "q", "a");
  state.markUsed("ai", "a");
  clock.t += 40 * 60_000;
  state.sweep();
  assert.deepEqual(state.getHistory("a"), []);
  // entri cooldown sudah dibuang: sisa waktu dihitung dari 0, bukan dari saat terakhir dipakai
  assert.equal(state.cooldownRemaining("ai", "a", 10_000_000), 10_000_000 - clock.t);
});
