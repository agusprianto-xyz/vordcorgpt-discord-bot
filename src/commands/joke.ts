import { SlashCommandBuilder } from "discord.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";
import { askOnce } from "./util.js";

const CATEGORIES: Record<string, string> = { programming: "Programming", ai: "Artificial intelligence", general: "Anything" };

export const joke: Command = {
  data: new SlashCommandBuilder()
    .setName("joke")
    .setDescription("Hear a clean, friendly joke")
    .addStringOption((o) =>
      o
        .setName("category")
        .setDescription("Joke category (default: programming)")
        .addChoices(...Object.entries(CATEGORIES).map(([value, name]) => ({ name, value })))
    )
    .addStringOption((o) =>
      o
        .setName("language")
        .setDescription("Language (default: English)")
        .addChoices({ name: "English", value: "English" }, { name: "Indonesian", value: "Indonesian" })
    )
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const key = interaction.options.getString("category") ?? "programming";
    const category = CATEGORIES[key] ?? CATEGORIES.programming!;
    const language = interaction.options.getString("language") ?? "English";
    const answer = await askOnce(
      ctx,
      interaction.user.id,
      `Tell one short, original, family-friendly joke in ${language} about ${key === "general" ? "any light topic" : category.toLowerCase()}. ` +
        `Do not make fun of any real person, group, religion, politics, or tragedy. Reply with the joke only.`
    );
    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, `Joke: ${category}`), answer);
  },
};
