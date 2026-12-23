import { PermissionFlagsBits, PermissionsBitField } from "discord.js";

/**
 * Izin yang diminta bot saat diundang. Tanpa Administrator.
 * - ManageMessages + ReadMessageHistory: /clear
 * - SendPolls: /poll
 * - ModerateMembers, KickMembers, BanMembers, ManageGuild: moderasi dan AutoMod
 * - AddReactions: reaksi 👍👎 di /feedback tipe saran
 * Opsional (tidak diminta di link undangan): MentionEveryone, hanya perlu kalau /announce dipakai dengan ping @everyone/@here.
 */
export const BOT_PERMISSIONS = new PermissionsBitField([
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.AddReactions,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.SendPolls,
  PermissionFlagsBits.ModerateMembers, // /warn, /mute, timeout otomatis
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.ManageGuild, // wajib untuk membuat aturan AutoMod dan menerima kejadiannya
]).bitfield;

export function botInviteUrl(clientId: string): string {
  const u = new URL("https://discord.com/oauth2/authorize");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("scope", "bot applications.commands");
  u.searchParams.set("permissions", BOT_PERMISSIONS.toString());
  return u.toString();
}
