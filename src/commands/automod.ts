import { InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { RULE_PREFIX } from "../moderation/auto.js";
import { applyRules, buildRules, loadWordLists } from "../moderation/rules.js";
import type { Command } from "./types.js";

export const automod: Command = {
  data: new SlashCommandBuilder()
    .setName("automod")
    .setDescription("Manage automatic moderation (staff only)")
    .addSubcommand((s) => s.setName("setup").setDescription("Create or update the protection rules"))
    .addSubcommand((s) => s.setName("status").setDescription("Show the protection rules"))
    .addSubcommand((s) => s.setName("disable").setDescription("Turn off the rules created by this bot"))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild)
    .toJSON(),
  async execute(interaction, ctx) {
    const reject = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral }).then(() => undefined);
    const guild = interaction.guild;
    if (!guild) return reject("This command only works inside a server.");
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return reject("You need the **Manage Server** permission.");
    if (!interaction.appPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return reject("I need the **Manage Server** permission to manage AutoMod rules.");
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const say = async (content: string) => {
      await interaction.editReply({ content: content.slice(0, 2000) });
    };
    const action = interaction.options.getSubcommand(true);

    if (action === "setup") {
      let lists;
      try {
        lists = await loadWordLists(ctx.config.automodFile);
      } catch (err) {
        console.error("automod.json bermasalah:", (err as Error).message);
        return say("The word list file (automod.json) could not be read. Please check it.");
      }
      const result = await applyRules(guild, buildRules(lists, ctx.config));
      const line = (label: string, names: string[]) => (names.length ? `**${label}:** ${names.join(", ")}` : "");
      return say(
        [
          line("Created", result.created),
          line("Updated", result.updated),
          line("Could not apply", result.failed),
          result.failed.length ? "A server rule of the same type may already exist. Check Server Settings > AutoMod." : "",
          "Members with Manage Server are exempt, so test with a regular account.",
        ]
          .filter(Boolean)
          .join("\n")
      );
    }

    const rules = [...(await guild.autoModerationRules.fetch()).values()];
    if (action === "status") {
      if (rules.length === 0) return say("No AutoMod rules yet. Run `/automod setup`.");
      return say(rules.map((r) => `${r.enabled ? "✅" : "⛔"} ${r.name}`).join("\n"));
    }

    const mine = rules.filter((r) => r.name.startsWith(RULE_PREFIX) && r.enabled);
    for (const rule of mine) await rule.setEnabled(false, "/automod disable");
    return say(mine.length ? `Turned off ${mine.length} rules. Run \`/automod setup\` to enable them again.` : "No active rules from this bot.");
  },
};
