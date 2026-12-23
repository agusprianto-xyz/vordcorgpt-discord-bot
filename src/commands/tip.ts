import { SlashCommandBuilder } from "discord.js";
import { sendLongReply } from "../reply.js";
import { buildTipPrompt, TIP_TOPICS } from "../tips.js";
import type { Command } from "./types.js";
import { askOnce } from "./util.js";

export const tip: Command = {
  data: new SlashCommandBuilder()
    .setName("tip")
    .setDescription("Get a practical tip about AI, coding, or productivity")
    .addStringOption((o) =>
      o
        .setName("topic")
        .setDescription("Topic (default: random)")
        .addChoices(...TIP_TOPICS.map((t) => ({ name: t.label, value: t.value })))
    )
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const chosen = interaction.options.getString("topic");
    const random = ctx.random ?? Math.random;
    const topic = TIP_TOPICS.find((t) => t.value === chosen) ?? TIP_TOPICS[Math.floor(random() * TIP_TOPICS.length)]!;
    const answer = await askOnce(ctx, interaction.user.id, buildTipPrompt(topic));
    await sendLongReply(interaction, `**💡 Tip: ${topic.label}**\n\n`, answer);
  },
};
