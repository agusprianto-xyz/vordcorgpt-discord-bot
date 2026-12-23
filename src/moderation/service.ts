import { EmbedBuilder, PermissionFlagsBits, type Guild, type GuildMember, type User } from "discord.js";
import { BRAND } from "../brand.js";
import type { Ctx } from "../commands/types.js";
import { NO_MENTIONS } from "../reply.js";
import { formatDuration } from "../text.js";
import type { Warning } from "./store.js";

/** null hanya kalau memang bukan member. Kesalahan lain dilempar supaya pemeriksaan hierarki tidak terlewati. */
export async function findMember(guild: Guild, userId: string): Promise<GuildMember | null> {
  try {
    return await guild.members.fetch(userId);
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    if (code === 10007 || code === 10013) return null;
    throw err;
  }
}

export const botMember = async (guild: Guild): Promise<GuildMember> => guild.members.me ?? (await guild.members.fetchMe());

/** Alasan moderator tidak boleh menindak target, atau null kalau boleh. */
export function actorRejection(guild: Guild, actor: GuildMember, targetId: string, target: GuildMember | null): string | null {
  if (targetId === actor.id) return "You cannot moderate yourself.";
  if (targetId === guild.members.me?.id) return "I cannot moderate myself.";
  if (targetId === guild.ownerId) return "The server owner cannot be moderated.";
  if (target && actor.id !== guild.ownerId && target.roles.highest.position >= actor.roles.highest.position) {
    return "That member's highest role is equal to or above yours.";
  }
  return null;
}

/** Alasan bot tidak sanggup menindak target (posisi role), atau null. */
export function botRejection(me: GuildMember, target: GuildMember): string | null {
  return target.roles.highest.position >= me.roles.highest.position
    ? "My role must be above that member's highest role. Move my role higher in Server Settings > Roles."
    : null;
}

export async function activeWarnings(ctx: Ctx, userId: string, now = Date.now()): Promise<Warning[]> {
  const cutoff = now - ctx.config.warnExpiryDays * 86_400_000;
  return (await ctx.warnings.list(userId)).filter((w) => w.at >= cutoff);
}

/** DM pemberitahuan. DM tertutup tidak menggagalkan tindakan. */
export async function notify(user: User, text: string): Promise<boolean> {
  try {
    await user.send({ content: text.slice(0, 2000), allowedMentions: NO_MENTIONS });
    return true;
  } catch {
    return false;
  }
}

export interface LogEntry {
  action: string;
  targetId: string;
  /** ID moderator atau "automod". */
  by: string;
  reason: string;
  detail?: string;
  color?: number;
}

export async function modLog(ctx: Ctx, guild: Guild, entry: LogEntry): Promise<void> {
  if (!ctx.config.modLogChannelId) return;
  try {
    const channel = await guild.channels.fetch(ctx.config.modLogChannelId);
    if (!channel?.isSendable()) throw new Error("MOD_LOG_CHANNEL_ID bukan channel teks");
    const embed = new EmbedBuilder()
      .setColor(entry.color ?? BRAND.color)
      .setTitle(entry.action)
      .addFields(
        { name: "Member", value: `<@${entry.targetId}> (${entry.targetId})` },
        { name: "Moderator", value: entry.by === "automod" ? "AutoMod" : `<@${entry.by}>`, inline: true },
        { name: "Reason", value: entry.reason.slice(0, 1024) || "No reason given" }
      )
      .setTimestamp();
    if (entry.detail) embed.addFields({ name: "Details", value: entry.detail.slice(0, 1024) });
    await channel.send({ embeds: [embed], allowedMentions: NO_MENTIONS });
  } catch (err) {
    console.warn("Log moderasi gagal dikirim:", (err as Error)?.message ?? err);
  }
}

export interface WarnResult {
  warning: Warning;
  total: number;
  /** Keterangan timeout otomatis, atau kenapa tidak bisa diterapkan. */
  escalation: string | null;
  notified: boolean;
}

export async function issueWarning(
  ctx: Ctx,
  guild: Guild,
  target: { user: User; member: GuildMember | null },
  by: string,
  reason: string
): Promise<WarnResult> {
  const userId = target.user.id;
  const warning = await ctx.warnings.add(userId, { reason, by, at: Date.now() });
  const total = (await activeWarnings(ctx, userId)).length;

  // Ambang tertinggi yang sudah tercapai berlaku.
  const step = [...ctx.config.warnTimeouts].reverse().find((s) => total >= s.count);
  let escalation: string | null = null;
  if (step && target.member) {
    const me = await botMember(guild);
    const length = formatDuration(step.minutes * 60);
    if (botRejection(me, target.member) || target.member.permissions.has(PermissionFlagsBits.Administrator)) {
      escalation = `Automatic timeout (${length}) could not be applied: the member is above my role or is an administrator.`;
    } else {
      try {
        await target.member.timeout(step.minutes * 60_000, `Automatic: ${total} active warnings`);
        escalation = `Timed out for ${length} (${total} active warnings).`;
      } catch (err) {
        console.warn("Timeout otomatis gagal:", (err as Error)?.message ?? err);
        escalation = `Automatic timeout (${length}) failed. Check my Moderate Members permission.`;
      }
    }
  }

  const notified = await notify(
    target.user,
    `You received a warning in **${guild.name}**.\nReason: ${reason}\nActive warnings: ${total}` +
      (escalation?.startsWith("Timed out") ? `\n${escalation}` : "")
  );
  await modLog(ctx, guild, {
    action: "Warning",
    targetId: userId,
    by,
    reason,
    detail: [`Warning ID: ${warning.id}`, `Active warnings: ${total}`, escalation].filter(Boolean).join("\n"),
    color: 0xfee75c,
  });
  return { warning, total, escalation, notified };
}
