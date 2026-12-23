import type { ChatInputCommandInteraction } from "discord.js";
import type { Ctx } from "../src/commands/types.js";
import { commands } from "../src/commands/index.js";
import type { Config } from "../src/config.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWarningStore } from "../src/moderation/store.js";
import { BotState } from "../src/state.js";
import type { AskParams, GeneratedImage, ImageParams, VordcorApi } from "../src/vordcor.js";

export const baseConfig: Config = {
  token: "t",
  clientId: "c",
  guildId: "g",
  secret: "s",
  apiUrl: "https://x/api/chat",
  modelId: "gemini/gemini-3.6-flash",
  provider: "gemini",
  allowedChannels: new Set(),
  cooldownMs: 20_000,
  imageCooldownMs: 60_000,
  maxConcurrent: 5,
  feedbackCooldownMs: 120_000,
  changelogFile: "/tidak/ada/changelog.json",
  dailyTipHourUtc: 1,
  stateFile: "/tidak/ada/state.json",
  moderationFile: "/tidak/ada/moderation.json",
  automodFile: "/tidak/ada/automod.json",
  warnExpiryDays: 90,
  warnTimeouts: [{ count: 3, minutes: 60 }],
  automodAutoWarn: true,
};

export interface FakeApi extends VordcorApi {
  askCalls: AskParams[];
  imageCalls: ImageParams[];
  onAsk: (p: AskParams) => Promise<string>;
  onImage: (p: ImageParams) => Promise<GeneratedImage>;
}

export function fakeApi(): FakeApi {
  const api: FakeApi = {
    askCalls: [],
    imageCalls: [],
    onAsk: async () => "Jawaban uji.",
    onImage: async () => ({ data: Buffer.from("png"), contentType: "image/png", extension: "png" }),
    ask(p) {
      api.askCalls.push(p);
      return api.onAsk(p);
    },
    image(p) {
      api.imageCalls.push(p);
      return api.onImage(p);
    },
  };
  return api;
}

export function makeCtx(over: { config?: Partial<Config>; clock?: { t: number }; ws?: number; site?: Ctx["checkSite"] } = {}) {
  const clock = over.clock ?? { t: 1_000_000 };
  const config = { ...baseConfig, ...over.config };
  const api = fakeApi();
  const ctx: Ctx = {
    config,
    warnings: createWarningStore(join(mkdtempSync(join(tmpdir(), "warn-")), "moderation.json")),
    state: new BotState({ maxConcurrent: config.maxConcurrent, now: () => clock.t }),
    api,
    client: { ws: { ping: over.ws ?? 42 } } as Ctx["client"],
    commands,
    startedAt: Date.now() - 3_725_000,
    checkSite: over.site ?? (async () => ({ level: "up", status: 200, ms: 100 })),
  };
  return { ctx, api, clock };
}

type Payload = Record<string, any>;

export function fakeInteraction(opts: { command: string; options?: Record<string, string>; userId?: string; channelId?: string; displayName?: string }) {
  const calls = { reply: [] as Payload[], deferReply: 0, editReply: [] as Payload[], followUp: [] as Payload[] };
  const options = opts.options ?? {};
  const i: Payload = {
    isChatInputCommand: () => true,
    isModalSubmit: () => false,
    commandName: opts.command,
    user: { id: opts.userId ?? "111111111111111111", displayName: opts.displayName ?? "Tester" },
    channelId: opts.channelId ?? "900000000000000001",
    createdTimestamp: 1000,
    deferred: false,
    replied: false,
    options: {
      getString(name: string, required?: boolean) {
        const v = options[name];
        if (v === undefined && required) throw new Error(`opsi wajib ${name} tidak ada`);
        return v ?? null;
      },
    },
    async reply(p: Payload) {
      calls.reply.push(p);
      i.replied = true;
    },
    async deferReply() {
      calls.deferReply++;
      i.deferred = true;
    },
    async editReply(p: Payload | string) {
      calls.editReply.push(typeof p === "string" ? { content: p } : p);
    },
    async followUp(p: Payload) {
      calls.followUp.push(p);
    },
    async fetchReply() {
      return { createdTimestamp: 1042 };
    },
  };
  return { interaction: i as unknown as ChatInputCommandInteraction, calls };
}

export const embedOf = (p: Payload) => (p.embeds[0] as { toJSON(): Payload }).toJSON();
