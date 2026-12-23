import { EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import { NO_MENTIONS } from "../reply.js";
import type { Command } from "./types.js";
import { discordTimestamp } from "./util.js";

const MAX_ROLES = 15;

export const userinfo: Command = {
  data: new SlashCommandBuilder()
    .setName("userinfo")
    .setDescription("Show information about a member")
    .addUserOption((o) => o.setName("user").setDescription("Member (default: you)"))
    .setContexts(InteractionContextType.Guild)
    .toJSON(),
  async execute(interaction) {
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({ content: "This command only works inside a server.", flags: MessageFlags.Ephemeral });
      return;
    }
    const user = interaction.options.getUser("user") ?? interaction.user;
    const member = await guild.members.fetch(user.id).catch(() => null);

    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle(member?.displayName ?? user.displayName)
      .setThumbnail(user.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: "Username", value: `${user.username}${user.bot ? " (bot)" : ""}`, inline: true },
        { name: "User ID", value: user.id, inline: true },
        {
          name: "Account created",
          value: `${discordTimestamp(user.createdTimestamp, "D")} (${discordTimestamp(user.createdTimestamp, "R")})`,
        }
      );

    if (member) {
      if (member.joinedTimestamp) {
        embed.addFields({
          name: "Joined this server",
          value: `${discordTimestamp(member.joinedTimestamp, "D")} (${discordTimestamp(member.joinedTimestamp, "R")})`,
        });
      }
      const roles = [...member.roles.cache.values()].filter((r) => r.id !== guild.id).sort((a, b) => b.position - a.position);
      const shown = roles.slice(0, MAX_ROLES).map((r) => `<@&${r.id}>`);
      if (roles.length > MAX_ROLES) shown.push(`+${roles.length - MAX_ROLES} more`);
      embed.addFields({ name: `Roles (${roles.length})`, value: shown.join(" ") || "None" });
    } else {
      embed.addFields({ name: "Membership", value: "Not a member of this server." });
    }

    await interaction.reply({ embeds: [embed], allowedMentions: NO_MENTIONS });
  },
};
