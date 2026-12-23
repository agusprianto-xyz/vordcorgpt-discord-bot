import { InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import type { Command } from "./types.js";

/** Discord menolak bulk delete untuk pesan berumur lebih dari 14 hari (diberi jarak 1 menit). */
const MAX_AGE_MS = 14 * 86_400_000 - 60_000;

export const clear: Command = {
  data: new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Delete recent messages in this channel (staff only)")
    .addIntegerOption((o) =>
      o.setName("amount").setDescription("How many messages to delete (1-100)").setRequired(true).setMinValue(1).setMaxValue(100)
    )
    .addUserOption((o) => o.setName("user").setDescription("Only delete messages from this user"))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setContexts(InteractionContextType.Guild)
    .toJSON(),
  async execute(interaction) {
    const reject = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral }).then(() => undefined);

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
      return reject("You need the **Manage Messages** permission to use this command.");
    }
    const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages];
    if (!interaction.appPermissions?.has(needed)) {
      return reject("I need View Channel, Read Message History, and Manage Messages in this channel.");
    }
    const channel = interaction.channel;
    if (!channel || channel.isDMBased() || !("bulkDelete" in channel)) return reject("Messages cannot be cleared in this channel.");

    const amount = interaction.options.getInteger("amount", true);
    const user = interaction.options.getUser("user");
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const recent = await channel.messages.fetch({ limit: 100 });
    const cutoff = Date.now() - MAX_AGE_MS;
    const targets = [...recent.values()]
      .filter((m) => !m.pinned && m.createdTimestamp > cutoff && (!user || m.author.id === user.id))
      .slice(0, amount);

    if (targets.length === 0) {
      await interaction.editReply({ content: "No matching messages from the last 14 days were found (pinned messages are kept)." });
      return;
    }
    const deleted = await channel.bulkDelete(targets, true);
    const note =
      deleted.size < amount
        ? " Only the 100 most recent messages are checked; pinned messages and messages older than 14 days are kept."
        : "";
    await interaction.editReply({ content: `Deleted ${deleted.size} message${deleted.size === 1 ? "" : "s"}.${note}` });
  },
};
