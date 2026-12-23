import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import { loadChangelog, type ChangelogEntry } from "../changelog.js";
import { NO_MENTIONS } from "../reply.js";
import type { Command } from "./types.js";

const FIELD_MAX = 1000;

function bulletList(changes: readonly string[]): string {
  const text = changes.map((c) => `• ${c}`).join("\n");
  return text.length <= FIELD_MAX ? text : `${text.slice(0, FIELD_MAX - 1)}…`;
}

export const changelog: Command = {
  data: new SlashCommandBuilder()
    .setName("changelog")
    .setDescription("See the latest product updates")
    .addStringOption((o) =>
      o
        .setName("product")
        .setDescription("Filter by product")
        .addChoices(
          { name: BRAND.vordcor.name, value: BRAND.vordcor.name },
          { name: BRAND.vaeltrixAi.name, value: BRAND.vaeltrixAi.name }
        )
    )
    .addIntegerOption((o) => o.setName("count").setDescription("Number of releases (default: 3)").setMinValue(1).setMaxValue(5))
    .toJSON(),
  async execute(interaction, ctx) {
    let entries: ChangelogEntry[];
    try {
      entries = await loadChangelog(ctx.config.changelogFile);
    } catch (err) {
      console.error("changelog.json bermasalah:", (err as Error).message);
      await interaction.reply({ content: "The changelog could not be read. Please notify the team.", flags: MessageFlags.Ephemeral });
      return;
    }

    const product = interaction.options.getString("product");
    if (product) entries = entries.filter((e) => e.product.toLowerCase() === product.toLowerCase());
    entries = entries.slice(0, interaction.options.getInteger("count") ?? 3);

    if (entries.length === 0) {
      await interaction.reply({
        content: `No changelog entries have been published${product ? ` for ${product}` : ""} yet.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(BRAND.color)
      .setTitle("Changelog")
      .addFields(
        entries.map((e) => ({
          name: `${e.product}${e.version ? ` ${e.version}` : ""} · ${e.date}`,
          value: bulletList(e.changes),
        }))
      );
    await interaction.reply({ embeds: [embed], allowedMentions: NO_MENTIONS });
  },
};
