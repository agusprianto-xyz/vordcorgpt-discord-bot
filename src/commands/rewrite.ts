import { SlashCommandBuilder } from "discord.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";
import { askOnce, quoted } from "./util.js";

const STYLES: Record<string, { name: string; instruction: string }> = {
  formal: { name: "Formal", instruction: "in a formal, professional tone" },
  casual: { name: "Casual", instruction: "in a relaxed, casual tone" },
  friendly: { name: "Friendly", instruction: "in a warm, friendly tone" },
  concise: { name: "Shorter", instruction: "as concisely as possible" },
  persuasive: { name: "Persuasive", instruction: "in a persuasive tone" },
  simple: { name: "Plain language", instruction: "in plain, easy to understand language" },
};

export const rewrite: Command = {
  data: new SlashCommandBuilder()
    .setName("rewrite")
    .setDescription("Rewrite text in a different style")
    .addStringOption((o) => o.setName("text").setDescription("Text to rewrite").setRequired(true).setMaxLength(3000))
    .addStringOption((o) =>
      o
        .setName("style")
        .setDescription("Writing style")
        .setRequired(true)
        .addChoices(...Object.entries(STYLES).map(([value, s]) => ({ name: s.name, value })))
    )
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const text = interaction.options.getString("text", true).trim();
    const style = STYLES[interaction.options.getString("style", true)] ?? STYLES.formal!;
    const answer = await askOnce(
      ctx,
      interaction.user.id,
      `Rewrite the text between the triple quotes ${style.instruction}, in the same language as the text. ` +
        `Keep the meaning and do not add facts. Reply with the rewritten text only.\n\n${quoted(text)}`
    );
    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, `Rewrite (${style.name}): ${text}`), answer);
  },
};
