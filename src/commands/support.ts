import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import type { Command } from "./types.js";
import type { Config } from "../config.js";

function channelRef(id: string | undefined, fallbackName: string): string {
  return id ? `<#${id}>` : `#${fallbackName}`;
}

export function supportFields(config: Pick<Config, "helpChannelId" | "bugChannelId" | "suggestionChannelId">) {
  return [
    { name: "Need help?", value: `Ask in ${channelRef(config.helpChannelId, "help")}. Include the product, what you tried, and any error message.` },
    { name: "Found a bug?", value: `Report it in ${channelRef(config.bugChannelId, "bug-reports")} with steps to reproduce.` },
    { name: "Have an idea?", value: `Share it in ${channelRef(config.suggestionChannelId, "suggestions")}.` },
    { name: "Direct contact", value: `${BRAND.email}\nGitHub: ${BRAND.github}` },
  ];
}

export const support: Command = {
  data: new SlashCommandBuilder().setName("support").setDescription("How to get help, report a bug, or contact the team").toJSON(),
  async execute(interaction, ctx) {
    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle("Support")
      .addFields(supportFields(ctx.config))
      .setFooter({ text: "Never share your password or API key with anyone, including staff." });
    await interaction.reply({ embeds: [embed] });
  },
};
