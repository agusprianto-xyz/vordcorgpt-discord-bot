import {
  ChannelType,
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { BRAND } from "../brand.js";
import { buildModal, readField } from "../forms.js";
import type { Command } from "./types.js";

type Ping = "none" | "everyone" | "here";

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export const announce: Command = {
  data: new SlashCommandBuilder()
    .setName("announce")
    .setDescription("Post an official announcement (staff only)")
    .addChannelOption((o) =>
      o
        .setName("channel")
        .setDescription("Target channel (default: the announcement channel)")
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    )
    .addStringOption((o) =>
      o
        .setName("ping")
        .setDescription("Notify members (default: none)")
        .addChoices({ name: "No ping", value: "none" }, { name: "@everyone", value: "everyone" }, { name: "@here", value: "here" })
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild)
    .toJSON(),
  async execute(interaction, ctx) {
    const reject = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral }).then(() => undefined);

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return reject("You need the **Manage Server** permission to post announcements.");
    }
    const channelId = interaction.options.getChannel("channel")?.id ?? ctx.config.announcementChannelId;
    if (!channelId) return reject("No announcement channel is set up. Choose one with the `channel` option.");

    const ping = (interaction.options.getString("ping") ?? "none") as Ping;
    await interaction.showModal(
      buildModal(`announce:${channelId}:${ping}`, "New announcement", [
        { id: "title", label: "Title", maxLength: 200 },
        { id: "message", label: "Message", paragraph: true, maxLength: 3800 },
        { id: "image", label: "Image URL (optional, https)", required: false, maxLength: 500 },
      ])
    );
  },
  async handleModal(interaction) {
    const [, channelId = "", ping = "none"] = interaction.customId.split(":");
    const reject = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral }).then(() => undefined);

    // Dicek ulang saat form dikirim: izin bisa berubah selagi form terbuka.
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return reject("You need the **Manage Server** permission to post announcements.");
    }
    const title = readField(interaction, "title");
    const body = readField(interaction, "message");
    const image = readField(interaction, "image");
    if (!title || !body) return reject("The title and message cannot be empty.");
    if (image && !isHttpsUrl(image)) return reject("The image URL must be a valid https link.");

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const answer = (content: string) => interaction.editReply({ content }).then(() => undefined);

    const guild = interaction.guild;
    const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
    if (!guild || !channel || channel.isDMBased() || !channel.isSendable() || channel.guildId !== guild.id) {
      return answer("I cannot post in that channel. Check that it exists and that I can see it.");
    }

    const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
    const pings = ping === "everyone" || ping === "here";
    if (pings) needed.push(PermissionFlagsBits.MentionEveryone);

    const me = guild.members.me ?? (await guild.members.fetchMe());
    if (!channel.permissionsFor(me)?.has([...needed, PermissionFlagsBits.EmbedLinks])) {
      return answer(
        `I am missing permissions in <#${channel.id}>: View Channel, Send Messages, Embed Links${pings ? ", Mention Everyone" : ""}.`
      );
    }
    const member = await guild.members.fetch(interaction.user.id);
    if (!channel.permissionsFor(member)?.has(needed)) {
      return answer(`You do not have permission to post${pings ? " with that ping" : ""} in <#${channel.id}>.`);
    }

    const embed = new EmbedBuilder().setColor(BRAND.color).setTitle(title).setDescription(body).setFooter({ text: BRAND.name }).setTimestamp();
    if (image) embed.setImage(image);

    const message = await channel.send({
      ...(pings ? { content: `@${ping}` } : {}),
      embeds: [embed],
      allowedMentions: { parse: pings ? ["everyone"] : [] },
    });
    await answer(`Announcement posted: ${message.url}`);
  },
};
