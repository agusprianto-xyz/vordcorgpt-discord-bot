import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import type { Command } from "./types.js";

export const about: Command = {
  data: new SlashCommandBuilder().setName("about").setDescription(`About ${BRAND.name} and its products`).toJSON(),
  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle(BRAND.name)
      .setDescription("Building practical AI products for everyday work. This community is the official home of both products below.")
      .addFields(
        { name: BRAND.vaeltrixAi.name, value: BRAND.vaeltrixAi.description },
        { name: BRAND.vordcor.name, value: BRAND.vordcor.description },
        { name: "Contact", value: BRAND.email }
      )
      .setFooter({ text: `© ${BRAND.name} 2026` });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(BRAND.vaeltrixAi.name).setURL(BRAND.vaeltrixAi.url),
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(BRAND.vordcor.name).setURL(BRAND.vordcor.url),
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("GitHub").setURL(BRAND.github)
    );

    await interaction.reply({ embeds: [embed], components: [row] });
  },
};
