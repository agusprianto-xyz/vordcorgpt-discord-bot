import { SlashCommandBuilder } from "discord.js";
import { buildModal, readField } from "../forms.js";
import { quoteHeader, sendLongReply } from "../reply.js";
import type { Command } from "./types.js";
import { askOnce, quoted } from "./util.js";

export const explainCode: Command = {
  data: new SlashCommandBuilder().setName("explain-code").setDescription("Paste code and get a step-by-step explanation").toJSON(),
  cooldown: "ai",
  modal: true,
  async execute(interaction) {
    await interaction.showModal(
      buildModal("explain-code", "Explain code", [
        { id: "language", label: "Language (optional)", required: false, maxLength: 30, placeholder: "TypeScript, Python, ..." },
        { id: "code", label: "Code", paragraph: true, maxLength: 3500 },
      ])
    );
  },
  async handleModal(interaction, ctx) {
    const language = readField(interaction, "language");
    const code = readField(interaction, "code");
    const answer = await askOnce(
      ctx,
      interaction.user.id,
      `Explain the following ${language || "(detect the language)"} code to a developer. Start with a one-sentence summary ` +
        `of what it does, then walk through it step by step, and point out bugs, risks, or improvements worth knowing. ` +
        `Be concise.\n\n${quoted(code)}`
    );
    const title = `Explain code${language ? ` (${language})` : ""}`;
    await sendLongReply(interaction, quoteHeader(interaction.user.displayName, title), answer);
  },
};
