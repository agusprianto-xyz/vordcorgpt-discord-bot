import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Config } from "./config.js";
import { NO_MENTIONS } from "./reply.js";
import { buildTipPrompt, TIP_TOPICS } from "./tips.js";
import type { VordcorApi } from "./vordcor.js";

const RETRY_MS = 15 * 60_000;
const CHECK_MS = 60_000;
const REMEMBERED_TIPS = 7;

interface TipState {
  lastDate?: string;
  recent: string[];
}

export interface DailyTipDeps {
  config: Pick<Config, "dailyTipChannelId" | "dailyTipHourUtc" | "stateFile" | "modelId" | "provider" | "clientId">;
  api: Pick<VordcorApi, "ask">;
  fetchChannel: (id: string) => Promise<unknown>;
  now?: () => number;
}

export type TickResult = "posted" | "not-due" | "busy" | "failed";

async function loadState(file: string): Promise<TipState> {
  try {
    const data = JSON.parse(await readFile(file, "utf8")) as Partial<TipState>;
    return {
      lastDate: typeof data.lastDate === "string" ? data.lastDate : undefined,
      recent: Array.isArray(data.recent) ? data.recent.filter((r) => typeof r === "string") : [],
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.warn("State tip harian tidak bisa dibaca:", (err as Error).message);
    return { recent: [] };
  }
}

async function saveState(file: string, state: TipState): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(state, null, 2));
  await rename(`${file}.tmp`, file);
}

interface Sendable {
  send(options: { content: string; allowedMentions: typeof NO_MENTIONS }): Promise<unknown>;
}

const isSendable = (c: unknown): c is Sendable => typeof (c as Sendable | null)?.send === "function";

/**
 * Tip harian otomatis: sekali per hari (UTC) pada atau setelah jam yang diatur. Kalau bot mati di jam itu,
 * tip dikirim begitu bot hidup lagi di hari yang sama. Gagal dicoba lagi 15 menit kemudian.
 */
export function createDailyTip(deps: DailyTipDeps) {
  const now = deps.now ?? Date.now;
  let state: TipState | null = null;
  let running = false;
  let retryAt = 0;

  return async function tick(): Promise<TickResult> {
    const { dailyTipChannelId, dailyTipHourUtc, stateFile } = deps.config;
    if (!dailyTipChannelId) return "not-due";
    if (running) return "busy";
    running = true;
    try {
      state ??= await loadState(stateFile);
      const time = now();
      const date = new Date(time);
      const today = date.toISOString().slice(0, 10);
      if (date.getUTCHours() < dailyTipHourUtc || state.lastDate === today || time < retryAt) return "not-due";

      try {
        const channel = await deps.fetchChannel(dailyTipChannelId);
        if (!isSendable(channel)) throw new Error("DAILY_TIP_CHANNEL_ID bukan channel yang bisa dikirimi pesan");

        const topic = TIP_TOPICS[Math.floor(time / 86_400_000) % TIP_TOPICS.length]!;
        const tip = await deps.api.ask({
          messages: [{ role: "user", content: buildTipPrompt(topic, state.recent) }],
          discordUserId: deps.config.clientId,
          modelId: deps.config.modelId,
          provider: deps.config.provider,
          autoSearch: false,
        });
        await channel.send({ content: `💡 **Daily tip: ${topic.label}**\n\n${tip}`.slice(0, 2000), allowedMentions: NO_MENTIONS });

        // Ditandai di memori dulu: walaupun file gagal ditulis, tip tidak akan terkirim berulang.
        state = { lastDate: today, recent: [...state.recent, tip.replace(/\s+/g, " ").slice(0, 120)].slice(-REMEMBERED_TIPS) };
        await saveState(stateFile, state).catch((err) => console.warn("State tip harian tidak tersimpan:", (err as Error).message));
        return "posted";
      } catch (err) {
        retryAt = time + RETRY_MS;
        console.error("Tip harian gagal:", (err as Error)?.message ?? err);
        return "failed";
      }
    } finally {
      running = false;
    }
  };
}

export function startDailyTip(deps: DailyTipDeps): NodeJS.Timeout | null {
  if (!deps.config.dailyTipChannelId) return null;
  const tick = createDailyTip(deps);
  void tick();
  const timer = setInterval(() => void tick(), CHECK_MS);
  timer.unref();
  return timer;
}
