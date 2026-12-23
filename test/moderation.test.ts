import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { parseWarnTimeouts } from "../src/config.js";
import { handleInteraction } from "../src/dispatch.js";
import { createAutomodHandler } from "../src/moderation/auto.js";
import { buildRules, INVITE_REGEX, loadWordLists, parseWordLists } from "../src/moderation/rules.js";
import { createWarningStore } from "../src/moderation/store.js";
import { fakeInteraction, makeCtx } from "./helpers.js";

interface Json {
  [key: string]: any;
}

const OWNER = "100000000000000000";
const MOD = "111111111111111111";
const USER = "222222222222222222";
const ADMINISH = "333333333333333333";
const BOT = "444444444444444444";

function world() {
  const actions: string[] = [];
  const member = (id: string, position: number) => {
    const m: Json = {
      id,
      user: { id, username: `u${position}`, bot: false, send: async (p: Json) => void actions.push(`dm:${id}:${p.content.split("\n")[0]}`) },
      roles: { highest: { position } },
      permissions: new PermissionsBitField(),
      isCommunicationDisabled: () => false,
      timeout: async (ms: number | null) => void actions.push(`timeout:${id}:${ms}`),
      kick: async () => void actions.push(`kick:${id}`),
    };
    return m;
  };
  const members: Record<string, Json> = { [OWNER]: member(OWNER, 1), [MOD]: member(MOD, 5), [USER]: member(USER, 1), [ADMINISH]: member(ADMINISH, 7), [BOT]: member(BOT, 6) };
  const guild: Json = {
    id: "g",
    name: "Arena",
    ownerId: OWNER,
    members: {
      me: members[BOT],
      fetch: async (id: string) => {
        if (!members[id]) throw Object.assign(new Error("Unknown Member"), { code: 10007 });
        return members[id];
      },
    },
    bans: {
      create: async (id: string) => void actions.push(`ban:${id}`),
      remove: async () => {
        throw Object.assign(new Error("Unknown Ban"), { code: 10026 });
      },
    },
  };
  return { guild, members, actions };
}

const ALL = new PermissionsBitField(PermissionsBitField.All);

async function run(ctx: ReturnType<typeof makeCtx>["ctx"], w: ReturnType<typeof world>, command: string, opts: Json = {}, extra: Json = {}) {
  const f = fakeInteraction({ command });
  const i = f.interaction as unknown as Json;
  Object.assign(i, {
    guild: w.guild,
    memberPermissions: ALL,
    appPermissions: ALL,
    options: {
      getUser: () => w.members[opts.user]?.user ?? (opts.user ? { id: opts.user, username: "x", send: async () => undefined } : null),
      getString: (n: string) => opts[n] ?? null,
      getInteger: (n: string) => opts[n] ?? null,
    },
    ...extra,
  });
  await handleInteraction(f.interaction, ctx);
  const last = f.calls.editReply.at(-1) ?? f.calls.reply.at(-1)!;
  return last as Json;
}

test("/warn: tercatat, DM terkirim, peringatan ke-3 memicu timeout", async () => {
  const { ctx } = makeCtx();
  const w = world();
  for (let n = 1; n <= 2; n++) assert.match((await run(ctx, w, "warn", { user: USER, reason: `r${n}` })).content, new RegExp(`\\*\\*${n}\\*\\*`));
  assert.equal(w.actions.filter((a) => a.startsWith("timeout")).length, 0);
  const third = await run(ctx, w, "warn", { user: USER, reason: "r3" });
  assert.match(third.content, /Timed out for 1h/);
  assert.ok(w.actions.includes(`timeout:${USER}:3600000`));
  assert.equal(w.actions.filter((a) => a.startsWith("dm:")).length, 3);

  const list = await run(ctx, w, "warnings", { user: USER });
  assert.equal(list.embeds[0].toJSON().title, "Active warnings: 3");
  assert.match((await run(ctx, w, "unwarn", { user: USER })).content, /Removed 3 warnings/);
  assert.match((await run(ctx, w, "warnings", { user: USER })).content, /no active warnings/);
});

test("moderasi menolak: diri sendiri, owner, role lebih tinggi, tanpa izin", async () => {
  const { ctx } = makeCtx();
  const w = world();
  for (const command of ["warn", "mute", "kick", "ban"]) {
    const args = { reason: "x", duration: 10 };
    assert.match((await run(ctx, w, command, { ...args, user: MOD })).content, /yourself/, command);
    assert.match((await run(ctx, w, command, { ...args, user: OWNER })).content, /owner/, command);
    assert.match((await run(ctx, w, command, { ...args, user: ADMINISH })).content, /above yours/, command);
    const denied = await run(ctx, w, command, { ...args, user: USER }, { memberPermissions: new PermissionsBitField() });
    assert.match(denied.content, /You need the/, command);
    const noBot = await run(ctx, w, command, { ...args, user: USER }, { appPermissions: new PermissionsBitField() });
    assert.match(noBot.content, /I need the/, command);
  }
  assert.deepEqual(w.actions, []);
});

test("bot tidak menindak member di atas rolenya", async () => {
  const { ctx } = makeCtx();
  const w = world();
  w.members[USER]!.roles.highest.position = 6;
  w.members[MOD]!.roles.highest.position = 8;
  assert.match((await run(ctx, w, "kick", { user: USER })).content, /My role must be above/);
  assert.deepEqual(w.actions, []);
});

test("/mute, /kick, /ban, /unban", async () => {
  const { ctx } = makeCtx();
  const w = world();
  assert.match((await run(ctx, w, "mute", { user: USER, duration: 10 })).content, /Muted .* for 10m/);
  assert.match((await run(ctx, w, "unmute", { user: USER })).content, /not muted/);
  assert.match((await run(ctx, w, "kick", { user: USER, reason: "spam" })).content, /Kicked/);
  assert.match((await run(ctx, w, "ban", { user: USER })).content, /Banned/);
  assert.deepEqual(w.actions.slice(-4).map((a) => a.split(":")[0]), ["dm", "kick", "dm", "ban"]);
  assert.match((await run(ctx, w, "ban", { user: "999999999999999999" })).content, /Banned/, "ban pengguna di luar server");
  assert.match((await run(ctx, w, "unban", { user_id: "abc" })).content, /not a valid/);
  assert.match((await run(ctx, w, "unban", { user_id: "999999999999999999" })).content, /not banned/);
});

test("kesalahan selain 'bukan member' tidak melewati pemeriksaan hierarki", async () => {
  const { ctx } = makeCtx();
  const w = world();
  const fetch = w.guild.members.fetch;
  w.guild.members.fetch = async (id: string) => {
    if (id === ADMINISH) throw new Error("jaringan");
    return fetch(id);
  };
  const orig = console.error;
  console.error = () => undefined;
  try {
    await run(ctx, w, "ban", { user: ADMINISH });
  } finally {
    console.error = orig;
  }
  assert.deepEqual(w.actions, []);
});

test("penyimpanan: tahan restart, aman untuk penulisan bersamaan, file rusak tidak ditimpa", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "ws-")), "d", "m.json");
  const store = createWarningStore(file);
  await Promise.all(Array.from({ length: 10 }, (_, i) => store.add(USER, { reason: String(i), by: MOD, at: i })));
  assert.equal((await createWarningStore(file).list(USER)).length, 10);
  await writeFile(file, "{rusak");
  await assert.rejects(createWarningStore(file).add(USER, { reason: "a", by: MOD, at: 1 }));
  assert.equal(await readFile(file, "utf8"), "{rusak");
});

test("AutoMod: peringatan otomatis hanya untuk aturan bot, dihitung sekali per 10 detik", async () => {
  const { ctx } = makeCtx();
  const w = world();
  let name = "Vaeltrix: Spam";
  w.guild.autoModerationRules = { fetch: async () => ({ name }) };
  let time = 1_000;
  const handle = createAutomodHandler(ctx, () => time);
  const event = (type = 1) => ({ action: { type }, guild: w.guild, userId: USER, ruleId: "r" }) as never;
  await handle(event(2));
  await handle(event());
  await handle(event());
  assert.equal((await ctx.warnings.list(USER)).length, 1);
  name = "Aturan orang lain";
  time += 20_000;
  await handle(event());
  assert.equal((await ctx.warnings.list(USER)).length, 1);
});

test("aturan AutoMod memenuhi batas Discord; regex hanya menangkap link undangan", async () => {
  const lists = await loadWordLists(fileURLToPath(new URL("../automod.json", import.meta.url)));
  const rules = buildRules(lists, { serverInviteUrl: "https://discord.gg/abc123", modLogChannelId: "1" });
  assert.equal(rules.length, 6);
  for (const r of rules) {
    assert.ok(r.name.length <= 100);
    for (const a of r.actions) assert.ok(((a.metadata as Json).customMessage ?? "").length <= 150);
    for (const word of r.triggerMetadata?.keywordFilter ?? []) assert.ok(word.length <= 60);
    for (const rx of r.triggerMetadata?.regexPatterns ?? []) assert.ok(rx.length <= 260);
  }
  assert.ok(rules[0]!.triggerMetadata!.allowList!.includes("*discord.gg/abc123*"));
  const rx = new RegExp(INVITE_REGEX.replace("(?i)", ""), "i");
  for (const bad of ["join discord.gg/xyz", "https://discord.com/invite/abc", "DSC.GG/promo"]) assert.ok(rx.test(bad), bad);
  for (const fine of ["https://vordcorgpt.vercel.app", "discord.com/developers", "tanya di discord yuk"]) assert.equal(rx.test(fine), false, fine);
  assert.throws(() => parseWordLists('{"promotion":"x"}'), /array/);
});

test("WARN_TIMEOUTS dibaca dan nilai tidak valid dibuang", () => {
  assert.deepEqual(parseWarnTimeouts("5:1440, 3:60"), [{ count: 3, minutes: 60 }, { count: 5, minutes: 1440 }]);
  assert.deepEqual(parseWarnTimeouts("a:b,2:999999,"), []);
});
