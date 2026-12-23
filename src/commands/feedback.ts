import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from "discord.js";
import { BRAND } from "../brand.js";
import type { Config } from "../config.js";
import { buildModal, readField, type FormField } from "../forms.js";
import { NO_MENTIONS } from "../reply.js";
import { formatDuration, truncate } from "../text.js";
import type { Command, Ctx } from "./types.js";

type Kind = "suggestion" | "bug" | "other";

const KINDS: Record<Kind, { label: string; heading: string; color: number; channel: (c: Config) => string | undefined }> = {
  suggestion: { label: "Suggestion", heading: "💡 Suggestion", color: BRAND.color, channel: (c) => c.suggestionChannelId },
  bug: { label: "Bug report", heading: "🐛 Bug report", color: 0xed4245, channel: (c) => c.bugChannelId },
  other: { label: "Question or other", heading: "💬 Feedback", color: 0x99aab5, channel: (c) => c.helpChannelId },
};

const isKind = (value: string | undefined): value is Kind => value !== undefined && Object.hasOwn(KINDS, value);

function fieldsFor(kind: Kind): FormField[] {
  const title: FormField = { id: "title", label: "Title", maxLength: 100 };
  if (kind !== "bug") return [title, { id: "details", label: "Details", paragraph: true, maxLength: 1500 }];
  return [
    title,
    { id: "details", label: "What happened?", paragraph: true, maxLength: 1500 },
    { id: "steps", label: "Steps to reproduce (optional)", paragraph: true, required: false, maxLength: 1000 },
  ];
}

/** Pesan penolakan (channel belum diatur atau masih cooldown), atau null kalau boleh. */
function rejection(ctx: Ctx, kind: Kind, userId: string): string | null {
  if (!KINDS[kind].channel(ctx.config)) {
    return `This feedback type is not set up yet. Please contact the team at ${BRAND.email}.`;
  }
  const wait = ctx.state.cooldownRemaining("feedback", userId, ctx.config.feedbackCooldownMs);
  return wait > 0 ? `Please wait ${formatDuration(Math.ceil(wait / 1000))} before sending more feedback.` : null;
}

export const feedback: Command = {
  data: new SlashCommandBuilder()
    .setName("feedback")
    .setDescription("Send a suggestion, bug report, or question to the team")
    .addStringOption((o) =>
      o
        .setName("type")
        .setDescription("What are you sending?")
        .setRequired(true)
        .addChoices(...Object.entries(KINDS).map(([value, k]) => ({ name: k.label, value })))
    )
    .toJSON(),
  async execute(interaction, ctx) {
    const type = interaction.options.getString("type", true);
    const kind: Kind = isKind(type) ? type : "other";
    const no = rejection(ctx, kind, interaction.user.id);
    if (no) {
      await interaction.reply({ content: no, flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.showModal(buildModal(`feedback:${kind}`, KINDS[kind].label, fieldsFor(kind)));
  },
  async handleModal(interaction, ctx) {
    const type = interaction.customId.split(":")[1];
    if (!isKind(type)) return;
    const userId = interaction.user.id;
    const no = rejection(ctx, type, userId);
    if (no) {
      await interaction.reply({ content: no, flags: MessageFlags.Ephemeral });
      return;
    }
    const kind = KINDS[type];
    ctx.state.markUsed("feedback", userId); // ditandai di awal supaya kirim ganda tertolak
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const channel = await interaction.client.channels.fetch(kind.channel(ctx.config)!);
      if (!channel?.isSendable()) throw new Error("channel tujuan feedback tidak bisa dikirimi pesan");

      const embed = new EmbedBuilder()
        .setColor(kind.color)
        .setAuthor({ name: interaction.user.displayName, iconURL: interaction.user.displayAvatarURL({ size: 64 }) })
        .setTitle(truncate(`${kind.heading}: ${readField(interaction, "title")}`, 256))
        .setDescription(readField(interaction, "details") || "(no details)")
        .addFields({ name: "From", value: `<@${userId}>` })
        .setTimestamp();
      const steps = type === "bug" ? readField(interaction, "steps") : "";
      if (steps) embed.addFields({ name: "Steps to reproduce", value: steps.slice(0, 1024) });

      const message = await channel.send({ embeds: [embed], allowedMentions: NO_MENTIONS });
      if (type === "suggestion") {
        // Reaksi hanya pelengkap: kalau izin Add Reactions tidak ada, saran tetap terkirim.
        try {
          await message.react("👍");
          await message.react("👎");
        } catch (err) {
          console.warn("Gagal menambah reaksi:", (err as Error)?.message ?? err);
        }
      }
      await interaction.editReply({ content: `Thank you. Your ${kind.label.toLowerCase()} was sent to <#${message.channelId}>.` });
    } catch (err) {
      ctx.state.clearUsed("feedback", userId);
      console.error("Feedback gagal terkirim:", (err as Error)?.message ?? err);
      await interaction.editReply({
        content: `Your message could not be delivered. Please try again later or email ${BRAND.email}.`,
      });
    }
  },
};
