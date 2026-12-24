import { ActivityType, Client, Events, GatewayIntentBits, Routes } from "discord.js";
import { commands } from "./commands/index.js";
import type { Ctx } from "./commands/types.js";
import { loadConfig } from "./config.js";
import { handleInteraction } from "./dispatch.js";
import { loginHint, registerHint } from "./startup.js";
import { checkSite } from "./health.js";
import { createAutomodHandler } from "./moderation/auto.js";
import { createWarningStore } from "./moderation/store.js";
import { startDailyTip } from "./scheduler.js";
import { BotState } from "./state.js";
import { createVordcorApi } from "./vordcor.js";

const config = loadConfig();

// Slash command tidak butuh intent khusus (tidak perlu Message Content Intent).
// allowedMentions kosong sebagai bawaan: jawaban AI tidak bisa memicu @everyone, @role, atau mention user.
// AutoModerationExecution (bukan intent khusus) memberi tahu bot saat AutoMod memblokir pesan.
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.AutoModerationExecution],
  allowedMentions: { parse: [] },
  presence: { status: "online", activities: [{ name: "/help", type: ActivityType.Listening }] },
});

const ctx: Ctx = {
  config,
  warnings: createWarningStore(config.moderationFile),
  state: new BotState({ maxConcurrent: config.maxConcurrent }),
  api: createVordcorApi({ apiUrl: config.apiUrl, secret: config.secret }),
  client,
  commands,
  startedAt: Date.now(),
  checkSite: (url) => checkSite(url),
};

client.once(Events.ClientReady, (c) => {
  console.log(`Bot online sebagai ${c.user.tag} dengan ${commands.length} command`);
  // Daftar ulang setiap start (aman diulang), jadi di hosting tidak perlu menjalankan "npm run register".
  c.rest
    .put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commands.map((cmd) => cmd.data) })
    .then(() => console.log(`${commands.length} slash command terdaftar di server ${config.guildId}`))
    .catch((err) => console.error(registerHint(err)));
  if (startDailyTip({ config, api: ctx.api, fetchChannel: (id) => c.channels.fetch(id) })) {
    console.log(`Tip harian aktif, dikirim mulai jam ${config.dailyTipHourUtc}:00 UTC`);
  }
});

const onAutomod = createAutomodHandler(ctx);
client.on(Events.AutoModerationActionExecution, (execution) => {
  onAutomod(execution).catch((err) => console.error("AutoMod gagal diproses:", (err as Error)?.message ?? err));
});

client.on(Events.InteractionCreate, (interaction) => {
  handleInteraction(interaction, ctx).catch((err) => console.error("Interaksi gagal:", err));
});

// Data cooldown tidak boleh dibuang sebelum cooldown terlama selesai.
const sweepHorizonMs = Math.max(10 * 60_000, config.cooldownMs, config.imageCooldownMs, config.feedbackCooldownMs);
setInterval(() => ctx.state.sweep(sweepHorizonMs), 5 * 60_000).unref();

process.on("unhandledRejection", (err) => console.error("unhandledRejection:", (err as Error)?.message ?? err));
process.on("SIGTERM", () => void client.destroy());
process.on("SIGINT", () => void client.destroy());

// Gagal login harus keluar dengan kode 1, supaya hosting menandainya "Crashed", bukan "Completed".
client.login(config.token).catch((err) => {
  console.error(loginHint(err));
  process.exit(1);
});
