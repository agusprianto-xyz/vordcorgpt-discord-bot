import test from "node:test";
import assert from "node:assert/strict";
import { commands } from "../src/commands/index.js";
import { handleInteraction } from "../src/dispatch.js";
import { VordcorError } from "../src/errors.js";
import { embedOf, fakeInteraction, makeCtx } from "./helpers.js";

const A = "111111111111111111";
const B = "222222222222222222";

async function run(ctx: ReturnType<typeof makeCtx>["ctx"], command: string, options: Record<string, string> = {}, extra: { userId?: string; channelId?: string } = {}) {
  const f = fakeInteraction({ command, options, ...extra });
  await handleInteraction(f.interaction, ctx);
  return f.calls;
}

test("registry: 35 command, nama unik, deskripsi valid, opsi sesuai batas Discord", () => {
  assert.equal(commands.length, 35);
  const names = commands.map((c) => c.data.name);
  assert.equal(new Set(names).size, names.length);
  for (const n of ["ask", "image", "translate", "summarize", "model", "reset", "about", "status", "ping", "support", "help"]) {
    assert.ok(names.includes(n), `/${n} harus ada`);
  }
  for (const c of commands) {
    assert.match(c.data.name, /^[a-z0-9_-]{1,32}$/);
    assert.ok(c.data.description.length >= 1 && c.data.description.length <= 100, `deskripsi /${c.data.name}`);
    for (const o of (c.data.options ?? []) as { choices?: unknown[]; description: string; required?: boolean }[]) {
      assert.ok(o.description.length <= 100);
      assert.ok((o.choices?.length ?? 0) <= 25);
    }
  }
  for (const n of ["ask", "image", "translate", "summarize"]) assert.ok(commands.find((c) => c.data.name === n)!.cooldown, `/${n} harus dijaga cooldown`);
});

test("/ask: balasan berisi kutipan pertanyaan dan jawaban, model default dipakai, mention dimatikan", async () => {
  const { ctx, api } = makeCtx();
  api.onAsk = async () => "Halo! Saya VordcorGPT. @everyone";
  const calls = await run(ctx, "ask", { question: "Siapa kamu?" });

  assert.equal(calls.deferReply, 1);
  assert.equal(api.askCalls[0]!.modelId, "gemini/gemini-3.6-flash");
  assert.equal(api.askCalls[0]!.discordUserId, A);
  const out = calls.editReply[0]!;
  assert.match(out.content, /^> \*\*Tester\*\*: Siapa kamu\?/);
  assert.match(out.content, /Halo! Saya VordcorGPT\./);
  assert.deepEqual(out.allowedMentions, { parse: [] });
});

test("/ask: riwayat dikirim di pertanyaan berikutnya, /reset menghapusnya", async () => {
  const { ctx, api, clock } = makeCtx();
  await run(ctx, "ask", { question: "Nama saya Budi" });
  clock.t += 25_000;
  await run(ctx, "ask", { question: "Siapa nama saya?" });
  const second = api.askCalls[1]!.messages;
  assert.deepEqual(second.map((m) => m.role), ["user", "assistant", "user"]);
  assert.equal(second[0]!.content, "Nama saya Budi");

  const reset = await run(ctx, "reset");
  assert.match(reset.reply[0]!.content, /cleared/);
  clock.t += 25_000;
  await run(ctx, "ask", { question: "Halo lagi" });
  assert.equal(api.askCalls[2]!.messages.length, 1);

  await run(ctx, "reset");
  const again = await run(ctx, "reset");
  assert.match(again.reply[0]!.content, /no conversation/i);
});

test("/ask: cooldown menolak pertanyaan beruntun, pengguna lain tidak terpengaruh", async () => {
  const { ctx, api } = makeCtx();
  await run(ctx, "ask", { question: "satu" });
  const blocked = await run(ctx, "ask", { question: "dua" });
  assert.equal(api.askCalls.length, 1);
  assert.match(blocked.reply[0]!.content, /Please wait 20s/);
  assert.equal(blocked.reply[0]!.flags !== undefined, true, "pesan cooldown harus ephemeral");

  await run(ctx, "ask", { question: "tiga" }, { userId: B });
  assert.equal(api.askCalls.length, 2);
});

test("/ask: gagal tidak menghabiskan cooldown dan menampilkan pesan ramah tanpa detail internal", async () => {
  const { ctx, api } = makeCtx();
  api.onAsk = async () => {
    throw new VordcorError("detail internal rahasia", "quota", 429);
  };
  const failed = await run(ctx, "ask", { question: "satu" });
  assert.match(failed.editReply[0]!.content, /⚠️ You have reached the usage limit/);
  assert.doesNotMatch(failed.editReply[0]!.content, /rahasia/);

  api.onAsk = async () => "berhasil";
  const retry = await run(ctx, "ask", { question: "dua" });
  assert.match(retry.editReply[0]!.content, /berhasil/, "boleh langsung coba lagi tanpa menunggu cooldown");

  api.onAsk = async () => {
    throw new Error("bug tak terduga");
  };
  const origError = console.error;
  console.error = () => undefined;
  try {
    const crash = await run(ctx, "ask", { question: "tiga" }, { userId: B });
    assert.match(crash.editReply[0]!.content, /unexpected error/);
    assert.doesNotMatch(crash.editReply[0]!.content, /bug tak terduga/);
  } finally {
    console.error = origError;
  }
});

test("/ask: pengguna yang sama tidak bisa menjalankan dua permintaan sekaligus", async () => {
  const { ctx, api } = makeCtx({ config: { cooldownMs: 0 } });
  let release!: () => void;
  api.onAsk = () => new Promise<string>((r) => (release = () => r("selesai")));

  const f1 = fakeInteraction({ command: "ask", options: { question: "pertama" } });
  const first = handleInteraction(f1.interaction, ctx);
  await new Promise((r) => setImmediate(r));
  const second = await run(ctx, "ask", { question: "kedua" });
  assert.match(second.reply[0]!.content, /still being processed/);

  release();
  await first;
  assert.match(f1.calls.editReply[0]!.content, /selesai/);
  api.onAsk = async () => "ok";
  const third = await run(ctx, "ask", { question: "ketiga" });
  assert.equal(third.deferReply, 1, "setelah selesai boleh bertanya lagi");
});

test("batas permintaan bersamaan: pengguna lain mendapat pesan sibuk", async () => {
  const { ctx, api } = makeCtx({ config: { cooldownMs: 0, maxConcurrent: 1 } });
  let release!: () => void;
  api.onAsk = () => new Promise<string>((r) => (release = () => r("ok")));
  const f1 = fakeInteraction({ command: "ask", options: { question: "a" } });
  const first = handleInteraction(f1.interaction, ctx);
  await new Promise((r) => setImmediate(r));
  const busy = await run(ctx, "ask", { question: "b" }, { userId: B });
  assert.match(busy.reply[0]!.content, /many requests/);
  release();
  await first;
});

test("channel: command AI hanya di channel yang diizinkan, command lain di mana saja", async () => {
  const OK = "900000000000000001";
  const { ctx, api } = makeCtx({ config: { allowedChannels: new Set([OK]) } });
  const wrong = await run(ctx, "ask", { question: "x" }, { channelId: "900000000000000002" });
  assert.match(wrong.reply[0]!.content, new RegExp(`<#${OK}>`));
  assert.equal(api.askCalls.length, 0);
  assert.equal(wrong.deferReply, 0);

  const ok = await run(ctx, "ask", { question: "x" }, { channelId: OK });
  assert.equal(ok.deferReply, 1);

  const about = await run(ctx, "about", {}, { channelId: "900000000000000002" });
  assert.equal(about.reply.length, 1);
});

test("jawaban panjang dipecah, dibatasi 4 pesan, tiap pesan <= 2000 karakter", async () => {
  const { ctx, api } = makeCtx();
  api.onAsk = async () => Array.from({ length: 600 }, (_, i) => `Baris ${i}: kalimat panjang untuk menguji pemecahan pesan.`).join("\n");
  const calls = await run(ctx, "ask", { question: "panjang" });
  const all = [...calls.editReply, ...calls.followUp];
  assert.equal(all.length, 4);
  for (const m of all) {
    assert.ok(m.content.length <= 2000, `panjang ${m.content.length}`);
    assert.deepEqual(m.allowedMentions, { parse: [] });
  }
  assert.match(all.at(-1)!.content, /truncated/);
});

test("/model: ganti, lihat, dan kembali ke default; /ask memakai model pilihan", async () => {
  const { ctx, api, clock } = makeCtx();
  const view = await run(ctx, "model");
  assert.match(view.reply[0]!.content, /Server default/);

  const set = await run(ctx, "model", { choice: "llama-70b" });
  assert.match(set.reply[0]!.content, /Llama 3\.3 70B/);
  await run(ctx, "ask", { question: "x" });
  assert.equal(api.askCalls[0]!.provider, "groq");
  assert.equal(api.askCalls[0]!.modelId, "groq/llama-3.3-70b-versatile");

  clock.t += 25_000;
  await run(ctx, "model", { choice: "default" });
  await run(ctx, "ask", { question: "y" });
  assert.equal(api.askCalls[1]!.provider, "gemini");
});

test("/translate dan /summarize menyusun prompt yang benar tanpa memakai riwayat", async () => {
  const { ctx, api, clock } = makeCtx();
  await run(ctx, "translate", { text: "Selamat pagi", to: "Japanese" });
  const t = api.askCalls[0]!.messages;
  assert.equal(t.length, 1);
  assert.match(t[0]!.content, /into Japanese/);
  assert.match(t[0]!.content, /"""\nSelamat pagi\n"""/);

  clock.t += 25_000;
  await run(ctx, "summarize", { text: "Teks panjang di sini.", style: "short" });
  assert.match(api.askCalls[1]!.messages[0]!.content, /one short paragraph/);
  clock.t += 25_000;
  await run(ctx, "summarize", { text: "Teks lain." });
  assert.match(api.askCalls[2]!.messages[0]!.content, /bullet points/, "gaya bawaan = poin-poin");
});

test("/image: melampirkan file gambar, cooldown terpisah dari command teks, error ramah", async () => {
  const { ctx, api } = makeCtx();
  const ok = await run(ctx, "image", { prompt: "kucing astronot" });
  const msg = ok.editReply[0]!;
  assert.equal(msg.files.length, 1);
  assert.match(msg.files[0].name, /^vordcorgpt-\d+\.png$/);
  assert.match(msg.content, /kucing astronot/);

  const text = await run(ctx, "ask", { question: "x" });
  assert.equal(text.deferReply, 1, "/ask tidak terkena cooldown /image");
  const again = await run(ctx, "image", { prompt: "lagi" });
  assert.match(again.reply[0]!.content, /Please wait 1m/);

  const { ctx: c2, api: a2 } = makeCtx();
  a2.onImage = async () => {
    throw new VordcorError("no image url", "empty", 502);
  };
  const failed = await run(c2, "image", { prompt: "x" });
  assert.match(failed.editReply[0]!.content, /empty response/);
  assert.equal(api.imageCalls.length, 1);
});

test("/about: embed berisi kedua produk dan 3 tombol link", async () => {
  const { ctx } = makeCtx();
  const calls = await run(ctx, "about");
  const embed = embedOf(calls.reply[0]!);
  assert.equal(embed.title, "VaeltrixLabs");
  const names = embed.fields.map((f: { name: string }) => f.name);
  assert.ok(names.includes("VaeltrixAI") && names.includes("VordcorGPT"));
  const row = (calls.reply[0]!.components[0] as { toJSON(): { components: { url: string; style: number }[] } }).toJSON();
  assert.equal(row.components.length, 3);
  for (const b of row.components) {
    assert.equal(b.style, 5, "ButtonStyle.Link");
    assert.match(b.url, /^https:\/\//);
  }
});

test("/status: cek kedua situs, warna sesuai kondisi terburuk, tidak melempar saat situs mati", async () => {
  const seen: string[] = [];
  const { ctx } = makeCtx({
    ws: 55.4,
    site: async (url) => {
      seen.push(url);
      return url.includes("vordcorgpt") ? { level: "down", ms: 8000, error: "timeout" } : { level: "up", status: 200, ms: 120 };
    },
  });
  const calls = await run(ctx, "status");
  assert.equal(calls.deferReply, 1);
  assert.equal(seen.length, 2);
  const embed = embedOf(calls.editReply[0]!);
  assert.equal(embed.color, 0xed4245);
  const text = embed.fields.map((f: { value: string }) => f.value).join("\n");
  assert.match(text, /Gateway 55 ms/);
  assert.match(text, /Uptime 1h 2m/);
  assert.match(text, /❌ Unreachable \(timeout\)/);
  assert.match(text, /✅ Operational \(120 ms\)/);
});

test("/ping, /support, /help", async () => {
  const { ctx } = makeCtx({ config: { helpChannelId: "700000000000000001" } });
  const ping = await run(ctx, "ping");
  assert.match(ping.editReply[0]!.content, /Round trip: \*\*42 ms\*\*/);

  const support = embedOf((await run(ctx, "support")).reply[0]!);
  const text = support.fields.map((f: { value: string }) => f.value).join("\n");
  assert.match(text, /<#700000000000000001>/);
  assert.match(text, /#bug-reports/);
  assert.match(text, /vaeltrixteam@gmail\.com/);

  const help = embedOf((await run(ctx, "help")).reply[0]!);
  const listed = help.fields.map((f: { value: string }) => f.value).join("\n");
  for (const c of commands) assert.ok(listed.includes(`/${c.data.name}`), `/help harus memuat /${c.data.name}`);
});
