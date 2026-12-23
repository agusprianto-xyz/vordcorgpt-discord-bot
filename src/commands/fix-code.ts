import { SlashCommandBuilder } from "discord.js";
import { buildModal, readField } from "../forms.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";
import { askOnce, quoted } from "./util.js";

export const fixCode: Command = {
  data: new SlashCommandBuilder().setName("fix-code").setDescription("Paste broken code and get a fix").toJSON(),
  cooldown: "ai",
  modal: true,
  async execute(interaction) {
    await interaction.showModal(
      buildModal("fix-code", "Fix code", [
        { id: "language", label: "Language (optional)", required: false, maxLength: 30, placeholder: "TypeScript, Python, ..." },
        { id: "code", label: "Code", paragraph: true, maxLength: 3500 },
        { id: "problem", label: "Error message or what goes wrong", paragraph: true, maxLength: 800 },
      ])
    );
  },
  async handleModal(interaction, ctx) {
    const language = readField(interaction, "language");
    const code = readField(interaction, "code");
    const problem = readField(interaction, "problem");
    const answer = await askOnce(
      ctx,
      interaction.user.id,
      `Fix the following ${language || "(detect the language)"} code. State the cause, give the corrected code in a code block, ` +
        `then briefly explain what changed. If you cannot determine the cause from what is given, say so.\n\n` +
        `Problem:\n${quoted(problem)}\n\nCode:\n${quoted(code)}`
    );
    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, `Fix code: ${problem}`), answer);
  },
};
