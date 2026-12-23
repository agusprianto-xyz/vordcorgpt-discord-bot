import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import { botInviteUrl } from "../permissions.js";
import type { Command } from "./types.js";

const link = (label: string, url: string) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);

export const invite: Command = {
  data: new SlashCommandBuilder().setName("invite").setDescription("Invite friends to the server or add the bot").toJSON(),
  async execute(interaction, ctx) {
    const { serverInviteUrl, clientId } = ctx.config;
    const buttons = [link("Add the bot", botInviteUrl(clientId))];
    if (serverInviteUrl) buttons.unshift(link("Server invite", serverInviteUrl));

    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle("Invite")
      .setDescription(
        serverInviteUrl
          ? `Share this link to invite friends:\n${serverInviteUrl}\n\nYou can also add the bot to your own server.`
          : "You can add the bot to your own server with the button below."
      );
    await interaction.reply({ embeds: [embed], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons)] });
  },
};
