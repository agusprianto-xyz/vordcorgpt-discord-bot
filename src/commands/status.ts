import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import { describeCheck } from "../health.js";
import { formatDuration } from "../text.js";
import type { Command } from "./types.js";

export const status: Command = {
  data: new SlashCommandBuilder().setName("status").setDescription("Check the status of the bot and our services").toJSON(),
  async execute(interaction, ctx) {
    await interaction.deferReply();

    const [vordcor, vaeltrix] = await Promise.all([ctx.checkSite(BRAND.vordcor.url), ctx.checkSite(BRAND.vaeltrixAi.url)]);
    const worst = [vordcor, vaeltrix].some((c) => c.level === "down")
      ? 0xed4245
      : [vordcor, vaeltrix].some((c) => c.level === "degraded")
        ? 0xfee75c
        : 0x57f287;

    const gateway = ctx.client.ws.ping;
    const embed = new EmbedBuilder()
      .setColor(worst)
      .setTitle("Service Status")
      .addFields(
        {
          name: "Bot",
          value: `✅ Online · Gateway ${gateway >= 0 ? `${Math.round(gateway)} ms` : "n/a"} · Uptime ${formatDuration((Date.now() - ctx.startedAt) / 1000)}`,
        },
        { name: BRAND.vordcor.name, value: `${describeCheck(vordcor)}\n${BRAND.vordcor.url}` },
        { name: BRAND.vaeltrixAi.name, value: `${describeCheck(vaeltrix)}\n${BRAND.vaeltrixAi.url}` },
        { name: "Detailed status", value: BRAND.vaeltrixAi.statusUrl }
      )
      .setFooter({ text: "These checks confirm that the websites respond; they do not test the AI models." })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  },
};
