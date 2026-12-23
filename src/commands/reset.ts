import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { Command } from "./types.js";

export const reset: Command = {
  data: new SlashCommandBuilder()
    .setName("reset")
    .setDescription("Clear the conversation context the bot remembers for you")
    .toJSON(),
  async execute(interaction, ctx) {
    const had = ctx.state.clearHistory(interaction.user.id);
    await interaction.reply({
      content: had ? "Your conversation context has been cleared." : "There was no conversation context to clear.",
      flags: MessageFlags.Ephemeral,
    });
  },
};
