import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PermissionFlagsBits, PermissionsBitField, type Interaction } from "discord.js";
import { parseChangelog } from "../src/changelog.js";
import { commands } from "../src/commands/index.js";
import { HELP_GROUPS } from "../src/commands/help.js";
import { handleInteraction } from "../src/dispatch.js";
import { botInviteUrl, BOT_PERMISSIONS } from "../src/permissions.js";
import { parseQuiz, shuffleQuiz } from "../src/quiz.js";
import { createDailyTip } from "../src/scheduler.js";
import { createVordcorApi } from "../src/vordcor.js";
import { embedOf, fakeApi, fakeInteraction, makeCtx } from "./helpers.js";

const USER = "111111111111111111";

interface Json {
  [key: string]: any;
}

async function slash(ctx: ReturnType<typeof makeCtx>["ctx"], command: string, options: Record<string, string> = {}, extra: Json = {}) {
  const f = fakeInteraction({ command, options });
  const i = f.interaction as unknown as Json;
  const modals: Json[] = [];
  i.showModal = async (m: { toJSON(): Json }) => void modals.push(m.toJSON());
  Object.assign(i, extra);
  await handleInteraction(f.interaction, ctx);
  return { ...f.calls, modals };
}

function modalSubmit(customId: string, values: Record<string, string>, extra: Json = {}) {
  const calls = { reply: [] as Json[], deferReply: [] as Json[], editReply: [] as Json[], followUp: [] as Json[] };
  const i: Json = {
    isChatInputCommand: () => false,
    isModalSubmit: () => true,
    customId,
    channelId: "900000000000000001",
    user: { id: USER, displayName: "Tester", displayAvatarURL: () => "https://cdn.example/a.png" },
    fields: { getTextInputValue: (id: string) => values[id] ?? "" },
    deferred: false,
    replied: false,
    reply: async (p: Json) => {
      calls.reply.push(p);
      i.replied = true;
    },
    deferReply: async (p: Json = {}) => {
      calls.deferReply.push(p);
      i.deferred = true;
    },
    editReply: async (p: Json) => void calls.editReply.push(p),
    followUp: async (p: Json) => void calls.followUp.push(p),
    ...extra,
  };
  return { interaction: i as unknown as Interaction, calls };
}

const perms = (...flags: bigint[]) => new PermissionsBitField(flags);

/* ── Aturan Discord ─────────────────────────────────────────────────────── */

test("semua command memenuhi batas Discord: opsi, urutan required, ukuran total", () => {
  for (const c of commands) {
    const options = (c.data.options ?? []) as Json[];
    assert.ok(options.length <= 25, c.data.name);
    let optionalSeen = false;
    let size = c.data.name.length + c.data.description.length;
    for (const o of options) {
      if (!o.required) optionalSeen = true;
      else assert.equal(optionalSeen, false, `/${c.data.name}: opsi wajib setelah opsional`);
      assert.match(o.name, /^[a-z0-9_-]{1,32}$/);
      size += o.name.length + o.description.length;
      for (const ch of o.choices ?? []) size += ch.name.length + String(ch.value).length;
    }
    assert.ok(size <= 8000, `/${c.data.name} terlalu besar: ${size}`);
  }
});

test("/help mengelompokkan setiap command tepat satu kali", async () => {
  const grouped = HELP_GROUPS.flatMap((g) => g.names);
  assert.deepEqual([...grouped].sort(), commands.map((c) => c.data.name).sort());
  const { ctx } = makeCtx();
  const out = await slash(ctx, "help");
  const embed = embedOf(out.reply[0]!);
  for (const f of embed.fields) assert.ok(f.value.length <= 1024, `${f.name}: ${f.value.length}`);
  const total = embed.title.length + embed.fields.reduce((n: number, f: Json) => n + f.name.length + f.value.length, 0);
  assert.ok(total <= 6000);
});

test("link undangan: izin lengkap tanpa Administrator", () => {
  const p = new PermissionsBitField(BOT_PERMISSIONS);
  assert.equal(p.has(PermissionFlagsBits.Administrator, false), false);
  for (const flag of ["SendMessages", "EmbedLinks", "AttachFiles", "ManageMessages", "SendPolls", "ReadMessageHistory"] as const) {
    assert.ok(p.has(PermissionFlagsBits[flag]), flag);
  }
  const url = new URL(botInviteUrl("123456789012345678"));
  assert.equal(url.searchParams.get("permissions"), BOT_PERMISSIONS.toString());
  assert.equal(url.searchParams.get("scope"), "bot applications.commands");
});

/* ── Command AI baru ────────────────────────────────────────────────────── */

for (const [name, values, expected] of [
  ["explain-code", { language: "Python", code: "print(1)" }, /Explain the following Python code/],
  ["fix-code", { language: "", code: "x =", problem: "SyntaxError" }, /Problem:\n"""\nSyntaxError/],
] as const) {
  test(`/${name}: membuka form, lalu menjawab saat form dikirim tanpa auto web search`, async () => {
    const { ctx, api } = makeCtx();
    const opened = await slash(ctx, name);
    assert.equal(opened.deferReply, 0, "form harus jadi respons pertama");
    assert.equal(opened.modals[0]!.custom_id, name);
    assert.equal(api.askCalls.length, 0);

    const m = modalSubmit(name, values);
    await handleInteraction(m.interaction, ctx);
    assert.equal(m.calls.deferReply.length, 1);
    assert.match(api.askCalls[0]!.messages[0]!.content, expected);
    assert.equal(api.askCalls[0]!.autoSearch, false);
    assert.match(m.calls.editReply[0]!.content, /Jawaban uji/);

    const again = await slash(ctx, name);
    assert.equal(again.modals.length, 0, "saat cooldown form tidak ditampilkan");
    assert.match(again.reply[0]!.content, /Please wait/);
  });
}

test("command form menghormati ALLOWED_CHANNEL_IDS", async () => {
  const { ctx, api } = makeCtx({ config: { allowedChannels: new Set(["1"]) } });
  const out = await slash(ctx, "fix-code");
  assert.equal(out.modals.length, 0);
  assert.match(out.reply[0]!.content, /only be used in <#1>/);
  const m = modalSubmit("fix-code", { code: "a", problem: "b" });
  await handleInteraction(m.interaction, ctx);
  assert.equal(api.askCalls.length, 0);
});

test("/rewrite, /prompt-helper, /tip, /joke menyusun prompt yang benar", async () => {
  const { ctx, api, clock } = makeCtx();
  ctx.random = () => 0;
  const run = async (name: string, options: Record<string, string>) => {
    clock.t += 25_000;
    const out = await slash(ctx, name, options);
    assert.match(out.editReply[0]!.content, /Jawaban uji/, name);
    return api.askCalls.at(-1)!.messages[0]!.content;
  };
  assert.match(await run("rewrite", { text: "halo", style: "formal" }), /formal, professional tone/);
  assert.match(await run("prompt-helper", { goal: "logo kedai kopi", type: "image" }), /AI image generator/);
  assert.match(await run("tip", {}), /writing ai prompts/);
  assert.match(await run("tip", { topic: "coding" }), /about programming/);
  assert.match(await run("joke", { language: "Indonesian", category: "ai" }), /in Indonesian about artificial intelligence/);
  assert.ok(api.askCalls.every((c) => c.autoSearch === false));
});

test("API: skipWebSearch hanya dikirim kalau autoSearch dimatikan", async () => {
  const bodies: Json[] = [];
  const langs: string[] = [];
  const api = createVordcorApi({
    apiUrl: "https://x/api/chat",
    secret: "s",
    fetchImpl: (async (_url: unknown, init: { body: string; headers: Record<string, string> }) => {
      langs.push(init.headers["x-vordcor-lang"]!);
      bodies.push(JSON.parse(init.body));
      return new Response('data: {"delta":"ok"}\n\ndata: [DONE]\n\n');
    }) as unknown as typeof fetch,
  });
  const base = { messages: [{ role: "user" as const, content: "x" }], discordUserId: USER, modelId: "m", provider: "p" };
  await api.ask(base);
  await api.ask({ ...base, autoSearch: false });
  assert.equal("skipWebSearch" in bodies[0]!, false);
  assert.equal(langs[0], "en");
  assert.equal(bodies[1]!.skipWebSearch, true);
});

/* ── Quiz ───────────────────────────────────────────────────────────────── */

const QUIZ = '{"question":"2+2?","options":["3","4","5","6"],"answer":1,"explanation":"Basic math."}';

test("parseQuiz: menerima JSON (dengan pagar kode) dan menolak bentuk yang tidak bisa dipercaya", () => {
  assert.equal(parseQuiz("```json\n" + QUIZ + "\n```")!.answer, 1);
  assert.equal(parseQuiz(QUIZ.replace('"answer":1', '"answer":"c"'))!.answer, 2);
  for (const bad of [
    "maaf saya tidak bisa",
    "{rusak}",
    QUIZ.replace('"answer":1', '"answer":4'),
    QUIZ.replace('"answer":1', '"answer":"E"'),
    QUIZ.replace('"6"', '"3"'),
    QUIZ.replace(',"6"', ""),
    QUIZ.replace("2+2?", ""),
  ]) {
    assert.equal(parseQuiz(bad), null, bad);
  }
});

test("shuffleQuiz menjaga jawaban benar", () => {
  const q = parseQuiz(QUIZ)!;
  for (const r of [0, 0.3, 0.6, 0.999]) {
    const s = shuffleQuiz(q, () => r);
    assert.equal(s.options[s.answer], "4");
    assert.deepEqual([...s.options].sort(), ["3", "4", "5", "6"]);
  }
});

test("/quiz: JSON rusak dua kali menampilkan error dan tidak menghabiskan cooldown", async () => {
  const { ctx, api } = makeCtx();
  api.onAsk = async () => "bukan json";
  const out = await slash(ctx, "quiz");
  assert.equal(api.askCalls.length, 2);
  assert.match(out.editReply[0]!.content, /unexpected format/);
  api.onAsk = async () => "bukan json";
  const retry = await slash(ctx, "quiz");
  assert.equal(retry.deferReply, 1);
});

/* ── Feedback ───────────────────────────────────────────────────────────── */

function feedbackChannel(fail = false) {
  const sent: Json[] = [];
  const reactions: string[] = [];
  const client = {
    channels: {
      fetch: async () => ({
        isSendable: () => true,
        send: async (p: Json) => {
          if (fail) throw new Error("Missing Permissions");
          sent.push(p);
          return { channelId: "700", react: async (e: string) => void reactions.push(e) };
        },
      }),
    },
  };
  return { client, sent, reactions };
}

test("/feedback: saran terkirim dengan reaksi, lalu cooldown", async () => {
  const { ctx } = makeCtx({ config: { suggestionChannelId: "700" } });
  const opened = await slash(ctx, "feedback", { type: "suggestion" });
  assert.equal(opened.modals[0]!.custom_id, "feedback:suggestion");

  const ch = feedbackChannel();
  const m = modalSubmit("feedback:suggestion", { title: "Dark mode", details: "Please @everyone" }, { client: ch.client });
  await handleInteraction(m.interaction, ctx);
  const embed = ch.sent[0]!.embeds[0].toJSON();
  assert.equal(embed.title, "💡 Suggestion: Dark mode");
  assert.deepEqual(ch.sent[0]!.allowedMentions, { parse: [] });
  assert.deepEqual(ch.reactions, ["👍", "👎"]);
  assert.match(m.calls.editReply[0]!.content, /<#700>/);

  const again = await slash(ctx, "feedback", { type: "suggestion" });
  assert.match(again.reply[0]!.content, /Please wait 2m/);
});

test("/feedback: channel belum diatur ditolak; gagal kirim tidak menghabiskan cooldown", async () => {
  const { ctx } = makeCtx({ config: { bugChannelId: "700" } });
  const none = await slash(ctx, "feedback", { type: "other" });
  assert.equal(none.modals.length, 0);
  assert.match(none.reply[0]!.content, /not set up/);

  const origError = console.error;
  console.error = () => undefined;
  try {
    const m = modalSubmit("feedback:bug", { title: "t", details: "d", steps: "1. x" }, { client: feedbackChannel(true).client });
    await handleInteraction(m.interaction, ctx);
    assert.match(m.calls.editReply[0]!.content, /could not be delivered/);
  } finally {
    console.error = origError;
  }
  const retry = await slash(ctx, "feedback", { type: "bug" });
  assert.equal(retry.modals.length, 1);
});

/* ── Announce, clear, poll ──────────────────────────────────────────────── */

test("/announce: hanya Manage Server; ping butuh izin; pesan terkirim dengan mention yang tepat", async () => {
  const { ctx } = makeCtx({ config: { announcementChannelId: "800" } });
  const noChannel = { getString: (n: string) => (n === "ping" ? "everyone" : null), getChannel: () => null };

  const denied = await slash(ctx, "announce", {}, { memberPermissions: perms(), options: noChannel });
  assert.equal(denied.modals.length, 0);
  assert.match(denied.reply[0]!.content, /Manage Server/);

  const staff = perms(PermissionFlagsBits.ManageGuild);
  const opened = await slash(ctx, "announce", {}, { memberPermissions: staff, options: noChannel });
  assert.equal(opened.modals[0]!.custom_id, "announce:800:everyone");

  const sent: Json[] = [];
  const all = perms(
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks,
    PermissionFlagsBits.MentionEveryone
  );
  const channel = (botPerms: PermissionsBitField) => ({
    id: "800",
    guildId: "g",
    isDMBased: () => false,
    isSendable: () => true,
    permissionsFor: (who: Json) => (who.bot ? botPerms : all),
    send: async (p: Json) => (sent.push(p), { url: "https://discord.com/channels/g/800/1" }),
  });
  const extra = (botPerms: PermissionsBitField) => ({
    memberPermissions: staff,
    guild: { id: "g", members: { me: { bot: true }, fetch: async () => ({ bot: false }) } },
    client: { channels: { fetch: async () => channel(botPerms) } },
  });

  const missing = modalSubmit("announce:800:everyone", { title: "T", message: "M" }, extra(perms(PermissionFlagsBits.ViewChannel)));
  await handleInteraction(missing.interaction, ctx);
  assert.match(missing.calls.editReply[0]!.content, /missing permissions/);
  assert.equal(sent.length, 0);

  const ok = modalSubmit("announce:800:everyone", { title: "T", message: "M" }, extra(all));
  await handleInteraction(ok.interaction, ctx);
  assert.equal(sent[0]!.content, "@everyone");
  assert.deepEqual(sent[0]!.allowedMentions, { parse: ["everyone"] });

  const quiet = modalSubmit("announce:800:none", { title: "T", message: "hi @everyone" }, extra(all));
  await handleInteraction(quiet.interaction, ctx);
  assert.equal(sent[1]!.content, undefined);
  assert.deepEqual(sent[1]!.allowedMentions, { parse: [] });

  const badUrl = modalSubmit("announce:800:none", { title: "T", message: "M", image: "javascript:x" }, extra(all));
  await handleInteraction(badUrl.interaction, ctx);
  assert.match(badUrl.calls.reply[0]!.content, /valid https/);
});

test("/clear: izin wajib, pesan lama dan yang dipin dilewati", async () => {
  const { ctx } = makeCtx();
  const now = Date.now();
  const messages = new Map<string, Json>(
    [
      { id: "1", createdTimestamp: now, pinned: false, author: { id: "a" } },
      { id: "2", createdTimestamp: now, pinned: true, author: { id: "a" } },
      { id: "3", createdTimestamp: now - 15 * 86_400_000, pinned: false, author: { id: "a" } },
      { id: "4", createdTimestamp: now, pinned: false, author: { id: "b" } },
    ].map((m) => [m.id, m])
  );
  let deleted: string[] = [];
  const channel = {
    isDMBased: () => false,
    messages: { fetch: async () => messages },
    bulkDelete: async (list: Json[]) => {
      deleted = list.map((m) => m.id);
      return new Map(list.map((m) => [m.id, m]));
    },
  };
  const options = { getInteger: () => 10, getUser: () => null };
  const staff = perms(PermissionFlagsBits.ManageMessages);
  const botPerms = perms(PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages);

  const denied = await slash(ctx, "clear", {}, { memberPermissions: perms(), appPermissions: botPerms, channel, options });
  assert.match(denied.reply[0]!.content, /Manage Messages/);
  assert.deepEqual(deleted, []);

  const ok = await slash(ctx, "clear", {}, { memberPermissions: staff, appPermissions: botPerms, channel, options });
  assert.deepEqual(deleted, ["1", "4"]);
  assert.match(ok.editReply[0]!.content, /Deleted 2 messages/);
});

test("/poll: poll native, jawaban duplikat dibuang, izin dicek", async () => {
  const { ctx } = makeCtx();
  const values: Record<string, string> = { question: "Pilih?", answer1: "A", answer2: "B", answer3: "a" };
  const options = { getString: (n: string) => values[n] ?? null, getInteger: () => null, getBoolean: () => null };
  const yes = perms(PermissionFlagsBits.SendPolls);

  const ok = await slash(ctx, "poll", {}, { options, memberPermissions: yes, appPermissions: yes });
  const poll = ok.reply[0]!.poll;
  assert.deepEqual(poll.answers, [{ text: "A" }, { text: "B" }]);
  assert.equal(poll.duration, 24);
  assert.equal(poll.allowMultiselect, false);

  const noUser = await slash(ctx, "poll", {}, { options, memberPermissions: perms(), appPermissions: yes });
  assert.match(noUser.reply[0]!.content, /You do not have permission/);
  const noBot = await slash(ctx, "poll", {}, { options, memberPermissions: yes, appPermissions: perms() });
  assert.match(noBot.reply[0]!.content, /Create Polls/);

  values.answer2 = "a";
  values.answer3 = "A";
  const dup = await slash(ctx, "poll", {}, { options, memberPermissions: yes, appPermissions: yes });
  assert.match(dup.reply[0]!.content, /at least two different/);
});

/* ── Changelog ──────────────────────────────────────────────────────────── */

test("parseChangelog: urut terbaru dulu, pesan error jelas untuk data salah", () => {
  const list = parseChangelog(
    JSON.stringify([
      { date: "2026-01-01", product: "VordcorGPT", changes: ["lama"] },
      { date: "2026-03-01", product: "VaeltrixAI", version: "2", changes: ["baru"] },
    ])
  );
  assert.equal(list[0]!.date, "2026-03-01");
  assert.throws(() => parseChangelog("{}"), /array/);
  assert.throws(() => parseChangelog('[{"date":"2026-02-30","product":"x","changes":["a"]}]'), /entri ke-1/);
  assert.throws(() => parseChangelog('[{"date":"2026-02-01","product":"x","changes":[]}]'), /changes/);
});

test("/changelog: kosong, terisi, filter, dan file rusak", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cl-"));
  const file = join(dir, "changelog.json");
  const { ctx } = makeCtx({ config: { changelogFile: file } });
  const options = (product: string | null) => ({ getString: () => product, getInteger: () => null });

  const empty = await slash(ctx, "changelog", {}, { options: options(null) });
  assert.match(empty.reply[0]!.content, /No changelog entries/);

  await writeFile(file, JSON.stringify([{ date: "2026-01-01", product: "VordcorGPT", changes: ["x".repeat(2000)] }]));
  const full = await slash(ctx, "changelog", {}, { options: options(null) });
  assert.ok(embedOf(full.reply[0]!).fields[0].value.length <= 1024);
  const other = await slash(ctx, "changelog", {}, { options: options("VaeltrixAI") });
  assert.match(other.reply[0]!.content, /for VaeltrixAI/);

  await writeFile(file, "[rusak");
  const origError = console.error;
  console.error = () => undefined;
  try {
    const broken = await slash(ctx, "changelog", {}, { options: options(null) });
    assert.match(broken.reply[0]!.content, /could not be read/);
  } finally {
    console.error = origError;
  }
});

/* ── Tip harian ─────────────────────────────────────────────────────────── */

test("tip harian: sekali sehari, tahan restart, coba lagi 15 menit setelah gagal", async () => {
  const dir = await mkdtemp(join(tmpdir(), "tip-"));
  const stateFile = join(dir, "data", "state.json");
  const api = fakeApi();
  const sent: Json[] = [];
  let time = Date.parse("2026-12-23T00:30:00Z");
  const deps = {
    config: {
      dailyTipChannelId: "1",
      dailyTipHourUtc: 1,
      stateFile,
      modelId: "m",
      provider: "p",
      clientId: "123456789012345678",
    },
    api,
    fetchChannel: async () => ({ send: async (p: Json) => void sent.push(p) }),
    now: () => time,
  };
  const tick = createDailyTip(deps);
  assert.equal(await tick(), "not-due");

  time = Date.parse("2026-12-23T01:00:00Z");
  const origError = console.error;
  console.error = () => undefined;
  api.onAsk = async () => {
    throw new Error("down");
  };
  assert.equal(await tick(), "failed");
  console.error = origError;
  api.onAsk = async () => "Tip pertama.";
  assert.equal(await tick(), "not-due", "belum 15 menit");
  time += 15 * 60_000;
  assert.equal(await tick(), "posted");
  assert.equal(await tick(), "not-due");
  assert.equal(await createDailyTip(deps)(), "not-due", "setelah restart tidak dikirim lagi");
  assert.equal(JSON.parse(await readFile(stateFile, "utf8")).lastDate, "2026-12-23");

  time = Date.parse("2026-12-24T05:00:00Z");
  assert.equal(await tick(), "posted");
  assert.equal(sent.length, 2);
  assert.match(api.askCalls.at(-1)!.messages[0]!.content, /Do not repeat.*\n- Tip pertama/s);
});
