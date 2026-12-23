import { SlashCommandBuilder } from "discord.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";
import { askOnce, quoted } from "./util.js";

export const LANGUAGES = [
  "Indonesian", "English", "Japanese", "Korean", "Mandarin Chinese", "Arabic",
  "Spanish", "French", "German", "Portuguese", "Russian", "Hindi", "Thai", "Vietnamese", "Malay",
] as const;

export const translate: Command = {
  data: new SlashCommandBuilder()
    .setName("translate")
    .setDescription("Translate text into another language")
    .addStringOption((o) => o.setName("text").setDescription("Text to translate").setRequired(true).setMaxLength(4000))
    .addStringOption((o) =>
      o
        .setName("to")
        .setDescription("Target language")
        .setRequired(true)
        .addChoices(...LANGUAGES.map((l) => ({ name: l, value: l })))
    )
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const text = interaction.options.getString("text", true).trim();
    const to = interaction.options.getString("to", true);

    const answer = await askOnce(
      ctx,
      interaction.user.id,
      `Translate the text between the triple quotes into ${to}. Preserve meaning, tone, and formatting. ` +
        `Reply with the translation only, without explanations.\n\n${quoted(text)}`
    );

    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, `Translate to ${to}: ${text}`), answer);
  },
};
