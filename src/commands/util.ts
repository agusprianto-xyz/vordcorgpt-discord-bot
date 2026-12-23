import type { Ctx } from "./types.js";

/** Satu pertanyaan sekali jalan ke VordcorGPT (tanpa riwayat), memakai model pilihan pengguna. */
export async function askOnce(ctx: Ctx, userId: string, prompt: string): Promise<string> {
  const model = ctx.state.getModel(userId, ctx.config);
  return ctx.api.ask({
    messages: [{ role: "user", content: prompt }],
    discordUserId: userId,
    modelId: model.id,
    provider: model.provider,
    autoSearch: false,
  });
}

/** Membungkus teks pengguna dengan pembatas supaya jelas mana instruksi dan mana data. */
export function quoted(text: string): string {
  return `"""\n${text}\n"""`;
}

export function discordTimestamp(ms: number, style: "F" | "R" | "D" = "F"): string {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}
