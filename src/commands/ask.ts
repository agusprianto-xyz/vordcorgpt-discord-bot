import { SlashCommandBuilder } from "discord.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";

export const ask: Command = {
  data: new SlashCommandBuilder()
    .setName("ask")
    .setDescription("Ask VordcorGPT a question")
    .addStringOption((o) => o.setName("question").setDescription("Your question").setRequired(true).setMaxLength(1500))
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const question = interaction.options.getString("question", true).trim();
    const userId = interaction.user.id;
    const model = ctx.state.getModel(userId, ctx.config);

    const answer = await ctx.api.ask({
      messages: [...ctx.state.getHistory(userId), { role: "user", content: question }],
      discordUserId: userId,
      modelId: model.id,
      provider: model.provider,
    });

    ctx.state.addExchange(userId, question, answer);
    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, question), answer);
  },
};
