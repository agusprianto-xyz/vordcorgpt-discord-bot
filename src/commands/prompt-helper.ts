import { SlashCommandBuilder } from "discord.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";
import { askOnce, quoted } from "./util.js";

const TYPES: Record<string, { name: string; hint: string }> = {
  general: { name: "General question", hint: "a general AI chat assistant" },
  coding: { name: "Coding", hint: "an AI coding assistant; include language, context, and expected behavior" },
  writing: { name: "Writing", hint: "an AI writing assistant; include audience, tone, and length" },
  image: { name: "Image generation", hint: "an AI image generator; include subject, style, lighting, and composition" },
};

export const promptHelper: Command = {
  data: new SlashCommandBuilder()
    .setName("prompt-helper")
    .setDescription("Turn a rough idea into a better AI prompt")
    .addStringOption((o) => o.setName("goal").setDescription("What do you want the AI to do?").setRequired(true).setMaxLength(1000))
    .addStringOption((o) =>
      o
        .setName("type")
        .setDescription("Kind of prompt (default: general)")
        .addChoices(...Object.entries(TYPES).map(([value, t]) => ({ name: t.name, value })))
    )
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const goal = interaction.options.getString("goal", true).trim();
    const type = TYPES[interaction.options.getString("type") ?? "general"] ?? TYPES.general!;
    const answer = await askOnce(
      ctx,
      interaction.user.id,
      `Improve a rough idea into a prompt for ${type.hint}. Do not carry out the idea yourself. Write one clear, specific ` +
        `prompt the user can copy, inside a single code block, in the same language as the idea. Then give at most 3 short tips ` +
        `explaining why it works.\n\nIdea:\n${quoted(goal)}`
    );
    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, `Prompt helper: ${goal}`), answer);
  },
};
