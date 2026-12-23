import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import type { Command } from "./types.js";

export const HELP_GROUPS: readonly { title: string; names: readonly string[] }[] = [
  {
    title: "AI tools",
    names: ["ask", "image", "translate", "summarize", "rewrite", "explain-code", "fix-code", "prompt-helper", "model", "reset"],
  },
  { title: "Community", names: ["quiz", "joke", "tip", "poll", "feedback", "invite"] },
  { title: "Information", names: ["about", "changelog", "status", "serverinfo", "userinfo", "support", "ping", "help"] },
  { title: "Staff", names: ["announce", "clear"] },
  { title: "Moderation", names: ["warn", "warnings", "unwarn", "mute", "unmute", "kick", "ban", "unban", "automod"] },
];

export const help: Command = {
  data: new SlashCommandBuilder().setName("help").setDescription("List all available commands").toJSON(),
  async execute(interaction, ctx) {
    const byName = new Map(ctx.commands.map((c) => [c.data.name, c]));
    const fields = HELP_GROUPS.map((group) => ({
      name: group.title,
      value: group.names
        .flatMap((n) => {
          const c = byName.get(n);
          return c ? [`\`/${n}\`${c.cooldown ? " *" : ""}: ${c.data.description}`] : [];
        })
        .join("\n"),
    })).filter((f) => f.value);

    const channels =
      ctx.config.allowedChannels.size > 0
        ? [...ctx.config.allowedChannels].map((id) => `<#${id}>`).join(", ")
        : "any channel";

    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle("Commands")
      .addFields(fields)
      .addFields({ name: "* AI commands", value: `Available in ${channels}, with a short cooldown per user.`.slice(0, 1024) });
    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
