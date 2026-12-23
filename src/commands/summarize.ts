import { SlashCommandBuilder } from "discord.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";
import { askOnce, quoted } from "./util.js";

const STYLES: Record<string, { name: string; instruction: string }> = {
  bullets: { name: "Key points (bullets)", instruction: "Summarize as 3 to 6 concise bullet points." },
  short: { name: "One short paragraph", instruction: "Summarize in one short paragraph of at most 3 sentences." },
  detailed: { name: "Detailed summary", instruction: "Write a structured summary with short headings and the important details." },
};

export const summarize: Command = {
  data: new SlashCommandBuilder()
    .setName("summarize")
    .setDescription("Summarize a piece of text")
    .addStringOption((o) => o.setName("text").setDescription("Text to summarize").setRequired(true).setMaxLength(4000))
    .addStringOption((o) =>
      o
        .setName("style")
        .setDescription("Summary style (default: key points)")
        .addChoices(...Object.entries(STYLES).map(([value, s]) => ({ name: s.name, value })))
    )
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const text = interaction.options.getString("text", true).trim();
    const style = STYLES[interaction.options.getString("style") ?? "bullets"] ?? STYLES.bullets!;

    const answer = await askOnce(
      ctx,
      interaction.user.id,
      `Summarize the text between the triple quotes in the same language as the text. ${style.instruction} ` +
        `Do not add information that is not in the text.\n\n${quoted(text)}`
    );

    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, `Summarize: ${text}`), answer);
  },
};
