import { fileURLToPath } from "node:url";

export interface Config {
  token: string;
  clientId: string;
  guildId: string;
  secret: string;
  apiUrl: string;
  modelId: string;
  provider: string;
  allowedChannels: Set<string>;
  cooldownMs: number;
  imageCooldownMs: number;
  maxConcurrent: number;
  helpChannelId?: string;
  bugChannelId?: string;
  suggestionChannelId?: string;
  announcementChannelId?: string;
  serverInviteUrl?: string;
  feedbackCooldownMs: number;
  /** Lokasi file changelog.json (dibaca setiap /changelog dipakai, jadi tidak perlu restart saat diedit). */
  changelogFile: string;
  dailyTipChannelId?: string;
  dailyTipHourUtc: number;
  /** File kecil untuk mengingat tip harian terakhir supaya tidak terkirim dua kali setelah restart. */
  stateFile: string;
  modLogChannelId?: string;
  /** Data peringatan. Di hosting wajib diletakkan di disk permanen (Volume). */
  moderationFile: string;
  /** Daftar kata untuk /automod setup. */
  automodFile: string;
  /** Peringatan lebih tua dari ini tidak dihitung. */
  warnExpiryDays: number;
  /** Timeout otomatis: pada jumlah peringatan `count`, timeout selama `minutes`. */
  warnTimeouts: { count: number; minutes: number }[];
  /** Pesan yang diblokir AutoMod otomatis dicatat sebagai peringatan. */
  automodAutoWarn: boolean;
}

/** Membaca file .env di folder kerja kalau ada. Variabel yang sudah diset di lingkungan (mis. di hosting) tidak ditimpa. */
function loadDotEnv(): void {
  try {
    process.loadEnvFile();
  } catch {
    /* tidak ada file .env: pakai variabel lingkungan dari hosting */
  }
}

function required(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`Variabel ${name} belum diisi di file .env`);
    process.exit(1);
  }
  return v;
}

function optional(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

function seconds(name: string, fallback: number): number {
  const n = Number(process.env[name] ?? fallback);
  return (Number.isFinite(n) && n >= 0 ? n : fallback) * 1000;
}

function hour(name: string, fallback: number): number {
  const n = Number(process.env[name] ?? fallback);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

function httpsUrl(name: string): string | undefined {
  const v = optional(name);
  if (!v) return undefined;
  try {
    if (new URL(v).protocol === "https:") return v;
  } catch {
    /* jatuh ke pesan di bawah */
  }
  console.error(`${name} harus berupa URL https yang valid, nilai ini diabaikan.`);
  return undefined;
}

/** Format "3:60,5:1440" (jumlah peringatan:menit timeout). Kosong = tanpa timeout otomatis. */
export function parseWarnTimeouts(raw: string): { count: number; minutes: number }[] {
  return raw
    .split(",")
    .map((part) => part.trim().split(":").map(Number))
    .flatMap(([count, minutes]) =>
      Number.isInteger(count) && count! > 0 && Number.isInteger(minutes) && minutes! > 0 && minutes! <= 40_320
        ? [{ count: count!, minutes: minutes! }]
        : []
    )
    .sort((a, b) => a.count - b.count);
}

export function loadRegisterConfig(): Pick<Config, "token" | "clientId" | "guildId"> {
  loadDotEnv();
  return { token: required("DISCORD_TOKEN"), clientId: required("DISCORD_CLIENT_ID"), guildId: required("DISCORD_GUILD_ID") };
}

export function loadConfig(): Config {
  loadDotEnv();
  const maxConcurrent = Number(process.env.MAX_CONCURRENT ?? 5);
  return {
    ...loadRegisterConfig(),
    secret: required("DISCORD_BOT_SECRET"),
    apiUrl: optional("VORDCOR_API_URL") ?? "https://vordcorgpt.vercel.app/api/chat",
    modelId: optional("MODEL_ID") ?? "gemini/gemini-3.6-flash",
    provider: optional("MODEL_PROVIDER") ?? "gemini",
    allowedChannels: new Set((process.env.ALLOWED_CHANNEL_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean)),
    cooldownMs: seconds("COOLDOWN_SECONDS", 20),
    imageCooldownMs: seconds("IMAGE_COOLDOWN_SECONDS", 60),
    maxConcurrent: Number.isInteger(maxConcurrent) && maxConcurrent > 0 ? maxConcurrent : 5,
    helpChannelId: optional("HELP_CHANNEL_ID"),
    bugChannelId: optional("BUG_CHANNEL_ID"),
    suggestionChannelId: optional("SUGGESTION_CHANNEL_ID"),
    announcementChannelId: optional("ANNOUNCEMENT_CHANNEL_ID"),
    serverInviteUrl: httpsUrl("SERVER_INVITE_URL"),
    feedbackCooldownMs: seconds("FEEDBACK_COOLDOWN_SECONDS", 120),
    changelogFile: optional("CHANGELOG_FILE") ?? fileURLToPath(new URL("../changelog.json", import.meta.url)),
    dailyTipChannelId: optional("DAILY_TIP_CHANNEL_ID"),
    dailyTipHourUtc: hour("DAILY_TIP_HOUR_UTC", 1),
    stateFile: optional("STATE_FILE") ?? fileURLToPath(new URL("../data/state.json", import.meta.url)),
    modLogChannelId: optional("MOD_LOG_CHANNEL_ID"),
    moderationFile: optional("MODERATION_FILE") ?? fileURLToPath(new URL("../data/moderation.json", import.meta.url)),
    automodFile: optional("AUTOMOD_FILE") ?? fileURLToPath(new URL("../automod.json", import.meta.url)),
    warnExpiryDays: Number(process.env.WARN_EXPIRY_DAYS) > 0 ? Number(process.env.WARN_EXPIRY_DAYS) : 90,
    warnTimeouts: parseWarnTimeouts(process.env.WARN_TIMEOUTS ?? "3:60,5:1440"),
    automodAutoWarn: process.env.AUTOMOD_AUTO_WARN?.trim().toLowerCase() !== "false",
  };
}
