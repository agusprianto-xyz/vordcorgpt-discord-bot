import {
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type User,
} from "discord.js";
import { BRAND } from "../brand.js";
import {
  activeWarnings,
  actorRejection,
  botMember,
  botRejection,
  findMember,
  issueWarning,
  modLog,
  notify,
} from "../moderation/service.js";
import { NO_MENTIONS } from "../reply.js";
import { formatDuration } from "../text.js";
import type { Command } from "./types.js";
import { discordTimestamp } from "./util.js";

const DAY_MIN = 1440;
const MUTE_DURATIONS = [
  { name: "5 minutes", value: 5 },
  { name: "10 minutes", value: 10 },
  { name: "1 hour", value: 60 },
  { name: "12 hours", value: 720 },
  { name: "1 day", value: DAY_MIN },
  { name: "1 week", value: 7 * DAY_MIN },
  { name: "28 days", value: 28 * DAY_MIN - 1 },
];

interface Prepared {
  guild: Guild;
  actor: GuildMember;
  say: (content: string) => Promise<void>;
}

/**
 * Pemeriksaan bersama: di dalam server, izin moderator dan bot. Balasan di-defer secara privat.
 * Mengembalikan null kalau sudah ditolak.
 */
async function prepare(interaction: ChatInputCommandInteraction, permission: bigint, label: string): Promise<Prepared | null> {
  const reject = async (content: string) => {
    await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    return null;
  };
  const guild = interaction.guild;
  if (!guild) return reject("This command only works inside a server.");
  if (!interaction.memberPermissions?.has(permission)) return reject(`You need the **${label}** permission.`);
  if (!interaction.appPermissions?.has(permission)) return reject(`I need the **${label}** permission. Please ask an administrator.`);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const say = async (content: string) => {
    await interaction.editReply({ content: content.slice(0, 2000), allowedMentions: NO_MENTIONS });
  };
  const actor = await guild.members.fetch(interaction.user.id);
  return { guild, actor, say };
}

const audit = (actor: GuildMember, reason: string) => `${actor.user.username}: ${reason}`.slice(0, 512);
const dmNote = (sent: boolean) => (sent ? "" : " (Their DMs are closed, so they were not notified.)");

function staff(name: string, description: string, permission: bigint) {
  return new SlashCommandBuilder()
    .setName(name)
    .setDescription(`${description} (staff only)`)
    .setDefaultMemberPermissions(permission)
    .setContexts(InteractionContextType.Guild);
}

export const warn: Command = {
  data: staff("warn", "Warn a member", PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member to warn").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(400))
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.ModerateMembers, "Moderate Members");
    if (!p) return;
    const user: User = interaction.options.getUser("user", true);
    if (user.bot) return p.say("Bots cannot be warned.");
    const member = await findMember(p.guild, user.id);
    if (!member) return p.say("That user is not a member of this server.");
    const no = actorRejection(p.guild, p.actor, user.id, member);
    if (no) return p.say(no);

    const result = await issueWarning(ctx, p.guild, { user, member }, p.actor.id, interaction.options.getString("reason", true).trim());
    await p.say(
      `Warned <@${user.id}>. Active warnings: **${result.total}** (ID \`${result.warning.id}\`).` +
        (result.escalation ? `\n${result.escalation}` : "") +
        dmNote(result.notified)
    );
  },
};

export const warnings: Command = {
  data: staff("warnings", "View a member's warnings", PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.ModerateMembers, "Moderate Members");
    if (!p) return;
    const user = interaction.options.getUser("user", true);
    const list = await activeWarnings(ctx, user.id);
    if (list.length === 0) return p.say(`<@${user.id}> has no active warnings.`);

    const lines = list
      .slice(-10)
      .reverse()
      .map(
        (w) =>
          `\`${w.id}\` ${discordTimestamp(w.at, "D")} by ${w.by === "automod" ? "AutoMod" : `<@${w.by}>`}\n${w.reason.slice(0, 200)}`
      );
    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle(`Active warnings: ${list.length}`)
      .setDescription(`<@${user.id}>\n\n${lines.join("\n\n")}`.slice(0, 4096))
      .setFooter({ text: `Warnings expire after ${ctx.config.warnExpiryDays} days.` });
    await interaction.editReply({ embeds: [embed], allowedMentions: NO_MENTIONS });
  },
};

export const unwarn: Command = {
  data: staff("unwarn", "Remove warnings from a member", PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addStringOption((o) => o.setName("id").setDescription("Warning ID (empty: remove all)").setMaxLength(12))
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.ModerateMembers, "Moderate Members");
    if (!p) return;
    const user = interaction.options.getUser("user", true);
    const no = actorRejection(p.guild, p.actor, user.id, await findMember(p.guild, user.id));
    if (no) return p.say(no);

    const id = interaction.options.getString("id")?.trim() || undefined;
    const removed = await ctx.warnings.remove(user.id, id);
    if (removed === 0) return p.say(id ? "No warning with that ID was found." : "There are no warnings to remove.");
    await modLog(ctx, p.guild, { action: "Warnings removed", targetId: user.id, by: p.actor.id, reason: id ? `ID ${id}` : "All warnings" });
    await p.say(`Removed ${removed} warning${removed === 1 ? "" : "s"} from <@${user.id}>.`);
  },
};

export const mute: Command = {
  data: staff("mute", "Time out a member", PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member to mute").setRequired(true))
    .addIntegerOption((o) => o.setName("duration").setDescription("How long").setRequired(true).addChoices(...MUTE_DURATIONS))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setMaxLength(400))
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.ModerateMembers, "Moderate Members");
    if (!p) return;
    const user = interaction.options.getUser("user", true);
    const member = await findMember(p.guild, user.id);
    if (!member) return p.say("That user is not a member of this server.");
    const no = actorRejection(p.guild, p.actor, user.id, member) ?? botRejection(await botMember(p.guild), member);
    if (no) return p.say(no);
    if (member.permissions.has(PermissionFlagsBits.Administrator)) return p.say("Administrators cannot be timed out.");

    const minutes = interaction.options.getInteger("duration", true);
    const reason = interaction.options.getString("reason")?.trim() || "No reason given";
    await member.timeout(minutes * 60_000, audit(p.actor, reason));
    const length = formatDuration(minutes * 60);
    const sent = await notify(user, `You were muted in **${p.guild.name}** for ${length}.\nReason: ${reason}`);
    await modLog(ctx, p.guild, { action: "Mute", targetId: user.id, by: p.actor.id, reason, detail: `Duration: ${length}` });
    await p.say(`Muted <@${user.id}> for ${length}.${dmNote(sent)}`);
  },
};

export const unmute: Command = {
  data: staff("unmute", "Remove a member's timeout", PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member to unmute").setRequired(true))
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.ModerateMembers, "Moderate Members");
    if (!p) return;
    const user = interaction.options.getUser("user", true);
    const member = await findMember(p.guild, user.id);
    if (!member) return p.say("That user is not a member of this server.");
    const no = actorRejection(p.guild, p.actor, user.id, member) ?? botRejection(await botMember(p.guild), member);
    if (no) return p.say(no);
    if (!member.isCommunicationDisabled()) return p.say("That member is not muted.");

    await member.timeout(null, audit(p.actor, "unmute"));
    await modLog(ctx, p.guild, { action: "Unmute", targetId: user.id, by: p.actor.id, reason: "Timeout removed", color: 0x57f287 });
    await p.say(`Unmuted <@${user.id}>.`);
  },
};

export const kick: Command = {
  data: staff("kick", "Kick a member", PermissionFlagsBits.KickMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member to kick").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setMaxLength(400))
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.KickMembers, "Kick Members");
    if (!p) return;
    const user = interaction.options.getUser("user", true);
    const member = await findMember(p.guild, user.id);
    if (!member) return p.say("That user is not a member of this server.");
    const no = actorRejection(p.guild, p.actor, user.id, member) ?? botRejection(await botMember(p.guild), member);
    if (no) return p.say(no);

    const reason = interaction.options.getString("reason")?.trim() || "No reason given";
    // DM dikirim sebelum kick: setelah keluar server, bot tidak bisa lagi mengirim pesan.
    const sent = await notify(user, `You were kicked from **${p.guild.name}**.\nReason: ${reason}`);
    await member.kick(audit(p.actor, reason));
    await modLog(ctx, p.guild, { action: "Kick", targetId: user.id, by: p.actor.id, reason, color: 0xed4245 });
    await p.say(`Kicked <@${user.id}>.${dmNote(sent)}`);
  },
};

export const ban: Command = {
  data: staff("ban", "Ban a user", PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName("user").setDescription("User to ban").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setMaxLength(400))
    .addIntegerOption((o) =>
      o
        .setName("delete_messages")
        .setDescription("Also delete their recent messages")
        .addChoices({ name: "Keep messages", value: 0 }, { name: "Last 24 hours", value: 1 }, { name: "Last 7 days", value: 7 })
    )
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.BanMembers, "Ban Members");
    if (!p) return;
    const user = interaction.options.getUser("user", true);
    const member = await findMember(p.guild, user.id);
    const me = await botMember(p.guild);
    const no = actorRejection(p.guild, p.actor, user.id, member) ?? (member ? botRejection(me, member) : null);
    if (no) return p.say(no);

    const reason = interaction.options.getString("reason")?.trim() || "No reason given";
    const days = interaction.options.getInteger("delete_messages") ?? 0;
    const sent = member ? await notify(user, `You were banned from **${p.guild.name}**.\nReason: ${reason}`) : true;
    await p.guild.bans.create(user.id, { reason: audit(p.actor, reason), deleteMessageSeconds: days * 86_400 });
    await modLog(ctx, p.guild, { action: "Ban", targetId: user.id, by: p.actor.id, reason, color: 0xed4245 });
    await p.say(`Banned <@${user.id}>.${dmNote(sent)}`);
  },
};

export const unban: Command = {
  data: staff("unban", "Lift a ban", PermissionFlagsBits.BanMembers)
    .addStringOption((o) => o.setName("user_id").setDescription("ID of the banned user").setRequired(true).setMaxLength(25))
    .toJSON(),
  async execute(interaction, ctx) {
    const p = await prepare(interaction, PermissionFlagsBits.BanMembers, "Ban Members");
    if (!p) return;
    const userId = interaction.options.getString("user_id", true).trim();
    if (!/^\d{15,25}$/.test(userId)) return p.say("That is not a valid user ID. Use the numbers only.");
    try {
      await p.guild.bans.remove(userId, audit(p.actor, "unban"));
    } catch (err) {
      if ((err as { code?: unknown }).code === 10026) return p.say("That user is not banned.");
      throw err;
    }
    await modLog(ctx, p.guild, { action: "Unban", targetId: userId, by: p.actor.id, reason: "Ban lifted", color: 0x57f287 });
    await p.say(`Unbanned <@${userId}>.`);
  },
};
