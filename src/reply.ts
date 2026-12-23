import type { InteractionEditReplyOptions, InteractionReplyOptions } from "discord.js";
import { splitMessage, truncate } from "./text.js";

/** Interaksi apa pun yang sudah di-defer: slash command atau modal. */
export interface Replyable {
  editReply(options: InteractionEditReplyOptions): Promise<unknown>;
  followUp(options: InteractionReplyOptions): Promise<unknown>;
}

export const NO_MENTIONS = { parse: [] as never[] };
export const MAX_CHUNKS = 4;

/** Header berisi siapa yang bertanya dan apa pertanyaannya, dikutip supaya mudah dibaca di channel ramai. */
export function quoteHeader(displayName: string, text: string): string {
  return `> **${truncate(displayName, 40)}**: ${truncate(text, 200)}\n\n`;
}

/**
 * Mengirim jawaban panjang: potongan pertama lewat editReply (setelah deferReply), sisanya lewat followUp.
 * Batas MAX_CHUNKS pesan supaya channel tidak dibanjiri. Mention selalu dimatikan.
 */
export async function sendLongReply(interaction: Replyable, header: string, answer: string): Promise<void> {
  let chunks = splitMessage(header + answer);
  if (chunks.length > MAX_CHUNKS) {
    chunks = chunks.slice(0, MAX_CHUNKS);
    chunks[MAX_CHUNKS - 1] += "\n\n*(The answer was truncated because it is too long. Try a more specific question.)*";
  }
  const [first, ...rest] = chunks;
  await interaction.editReply({ content: first ?? "…", allowedMentions: NO_MENTIONS });
  for (const chunk of rest) {
    await interaction.followUp({ content: chunk, allowedMentions: NO_MENTIONS });
  }
}
