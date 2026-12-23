import { ChannelType, EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import { NO_MENTIONS } from "../reply.js";
import type { Command } from "./types.js";
import { discordTimestamp } from "./util.js";

export const serverinfo: Command = {
  data: new SlashCommandBuilder()
    .setName("serverinfo")
    .setDescription("Show information about this server")
    .setContexts(InteractionContextType.Guild)
    .toJSON(),
  async execute(interaction) {
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({ content: "This command only works inside a server.", flags: MessageFlags.Ephemeral });
      return;
    }

    const types = [...guild.channels.cache.values()].map((c) => c.type);
    const count = (...wanted: ChannelType[]) => types.filter((t) => wanted.includes(t)).length;

    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle(guild.name)
      .addFields(
        { name: "Members", value: guild.memberCount.toLocaleString("en-US"), inline: true },
        { name: "Owner", value: `<@${guild.ownerId}>`, inline: true },
        { name: "Created", value: `${discordTimestamp(guild.createdTimestamp, "D")} (${discordTimestamp(guild.createdTimestamp, "R")})` },
        {
          name: "Channels",
          value:
            `${count(ChannelType.GuildText, ChannelType.GuildAnnouncement)} text, ` +
            `${count(ChannelType.GuildVoice, ChannelType.GuildStageVoice)} voice, ` +
            `${count(ChannelType.GuildForum, ChannelType.GuildMedia)} forum, ` +
            `${count(ChannelType.GuildCategory)} categories`,
        },
        { name: "Roles", value: String(Math.max(0, guild.roles.cache.size - 1)), inline: true },
        { name: "Emojis", value: String(guild.emojis.cache.size), inline: true },
        { name: "Boosts", value: `${guild.premiumSubscriptionCount ?? 0} (level ${guild.premiumTier})`, inline: true }
      )
      .setFooter({ text: `Server ID: ${guild.id}` });

    const icon = guild.iconURL({ size: 256 });
    if (icon) embed.setThumbnail(icon);
    await interaction.reply({ embeds: [embed], allowedMentions: NO_MENTIONS });
  },
};
