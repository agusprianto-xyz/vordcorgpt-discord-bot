import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { Command } from "./types.js";

export const ping: Command = {
  data: new SlashCommandBuilder().setName("ping").setDescription("Check the bot's response time").toJSON(),
  async execute(interaction, ctx) {
    await interaction.reply({ content: "Pinging…", flags: MessageFlags.Ephemeral });
    const sent = await interaction.fetchReply();
    const roundTrip = sent.createdTimestamp - interaction.createdTimestamp;
    const gateway = ctx.client.ws.ping;
    await interaction.editReply(
      `Pong. Round trip: **${roundTrip} ms** · Gateway: **${gateway >= 0 ? Math.round(gateway) : "n/a"} ms**`
    );
  },
};
