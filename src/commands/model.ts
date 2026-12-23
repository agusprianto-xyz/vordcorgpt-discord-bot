import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { DEFAULT_MODEL_KEY, MODEL_OPTIONS } from "../models.js";
import type { Command } from "./types.js";

export const model: Command = {
  data: new SlashCommandBuilder()
    .setName("model")
    .setDescription("View or change the AI model used for your questions")
    .addStringOption((o) =>
      o
        .setName("choice")
        .setDescription("Model to use (leave empty to view your current model)")
        .addChoices(
          { name: "Server default", value: DEFAULT_MODEL_KEY },
          ...MODEL_OPTIONS.map((m) => ({ name: m.label, value: m.key }))
        )
    )
    .toJSON(),
  async execute(interaction, ctx) {
    const userId = interaction.user.id;
    const choice = interaction.options.getString("choice");

    if (choice) {
      ctx.state.setModel(userId, choice);
      const now = ctx.state.getModel(userId, ctx.config);
      await interaction.reply({ content: `Model set to **${now.label}**.`, flags: MessageFlags.Ephemeral });
      return;
    }

    const current = ctx.state.getModel(userId, ctx.config);
    const list = [{ label: "Server default" }, ...MODEL_OPTIONS].map((m) => `• ${m.label}`).join("\n");
    await interaction.reply({
      content: `Your current model: **${current.label}**\n\nAvailable models:\n${list}\n\nChange it with \`/model choice:<model>\`.`,
      flags: MessageFlags.Ephemeral,
    });
  },
};
