import { AttachmentBuilder, SlashCommandBuilder } from "discord.js";
import { NO_MENTIONS, quoteHeader } from "../reply.js";
import type { Command } from "./types.js";

export const image: Command = {
  data: new SlashCommandBuilder()
    .setName("image")
    .setDescription("Generate an image with AI")
    .addStringOption((o) =>
      o.setName("prompt").setDescription("Describe the image you want").setRequired(true).setMaxLength(500)
    )
    .toJSON(),
  cooldown: "image",
  async execute(interaction, ctx) {
    const prompt = interaction.options.getString("prompt", true).trim();
    const img = await ctx.api.image({ prompt, discordUserId: interaction.user.id });
    const file = new AttachmentBuilder(img.data, { name: `vordcorgpt-${Date.now()}.${img.extension}` });
    await interaction.editReply({
      content: quoteHeader(interaction.user.displayName, prompt).trimEnd(),
      files: [file],
      allowedMentions: NO_MENTIONS,
    });
  },
};
