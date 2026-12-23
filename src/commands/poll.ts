import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { NO_MENTIONS } from "../reply.js";
import type { Command } from "./types.js";

const MAX_ANSWERS = 10;
const DURATIONS = [
  { name: "1 hour", value: 1 },
  { name: "4 hours", value: 4 },
  { name: "8 hours", value: 8 },
  { name: "24 hours", value: 24 },
  { name: "3 days", value: 72 },
  { name: "1 week", value: 168 },
];

const builder = new SlashCommandBuilder()
  .setName("poll")
  .setDescription("Create a native Discord poll")
  .addStringOption((o) => o.setName("question").setDescription("Poll question").setRequired(true).setMaxLength(300));

// Discord mewajibkan opsi required diletakkan sebelum opsi opsional.
for (let i = 1; i <= MAX_ANSWERS; i++) {
  builder.addStringOption((o) => o.setName(`answer${i}`).setDescription(`Answer ${i}`).setRequired(i <= 2).setMaxLength(55));
}
builder
  .addIntegerOption((o) => o.setName("duration").setDescription("How long the poll runs (default: 24 hours)").addChoices(...DURATIONS))
  .addBooleanOption((o) => o.setName("multiple").setDescription("Allow selecting more than one answer"));

export const poll: Command = {
  data: builder.toJSON(),
  async execute(interaction) {
    const reject = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral }).then(() => undefined);

    // Bot tidak boleh jadi jalan pintas: pengguna dan bot sama-sama harus boleh membuat poll di channel ini.
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.SendPolls)) {
      return reject("You do not have permission to create polls in this channel.");
    }
    if (!interaction.appPermissions?.has(PermissionFlagsBits.SendPolls)) {
      return reject("I do not have the **Create Polls** permission in this channel. Please ask an administrator.");
    }

    const question = interaction.options.getString("question", true).trim();
    const answers: string[] = [];
    for (let i = 1; i <= MAX_ANSWERS; i++) {
      const value = interaction.options.getString(`answer${i}`)?.trim();
      if (value && !answers.some((a) => a.toLowerCase() === value.toLowerCase())) answers.push(value);
    }
    if (!question || answers.length < 2) return reject("A poll needs a question and at least two different answers.");

    await interaction.reply({
      poll: {
        question: { text: question },
        answers: answers.map((text) => ({ text })),
        duration: interaction.options.getInteger("duration") ?? 24,
        allowMultiselect: interaction.options.getBoolean("multiple") ?? false,
      },
      allowedMentions: NO_MENTIONS,
    });
  },
};
