import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { BRAND } from "../brand.js";
import { VordcorError } from "../errors.js";
import { buildQuizPrompt, LETTERS, parseQuiz, shuffleQuiz, type Quiz } from "../quiz.js";
import { NO_MENTIONS } from "../reply.js";
import { truncate } from "../text.js";
import type { Command } from "./types.js";
import { askOnce } from "./util.js";

const ANSWER_TIME_MS = 60_000;

function questionText(quiz: Quiz): string {
  return `${quiz.question}\n\n${quiz.options.map((o, i) => `**${LETTERS[i]}.** ${o}`).join("\n")}`;
}

/** Tombol A-D. Kalau `reveal`, tombol dimatikan: jawaban benar hijau, pilihan salah merah. */
function buttons(quiz: Quiz, reveal?: { picked?: number }): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...LETTERS.map((letter, i) => {
      let style = ButtonStyle.Primary;
      if (reveal) style = i === quiz.answer ? ButtonStyle.Success : i === reveal.picked ? ButtonStyle.Danger : ButtonStyle.Secondary;
      return new ButtonBuilder().setCustomId(`quiz:${i}`).setLabel(letter).setStyle(style).setDisabled(Boolean(reveal));
    })
  );
}

function resultEmbed(quiz: Quiz, title: string, verdict: string, color: number): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(`${questionText(quiz)}\n\n${verdict}`);
  if (quiz.explanation) embed.addFields({ name: "Explanation", value: quiz.explanation });
  return embed;
}

export const quiz: Command = {
  data: new SlashCommandBuilder()
    .setName("quiz")
    .setDescription("Answer an AI-generated multiple-choice question")
    .addStringOption((o) => o.setName("topic").setDescription("Quiz topic (default: AI and programming)").setMaxLength(100))
    .addStringOption((o) =>
      o
        .setName("difficulty")
        .setDescription("Difficulty (default: medium)")
        .addChoices({ name: "Easy", value: "easy" }, { name: "Medium", value: "medium" }, { name: "Hard", value: "hard" })
    )
    .toJSON(),
  cooldown: "ai",
  async execute(interaction, ctx) {
    const topic = interaction.options.getString("topic")?.trim() || "artificial intelligence and programming";
    const difficulty = interaction.options.getString("difficulty") ?? "medium";

    let parsed: Quiz | null = null;
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      parsed = parseQuiz(await askOnce(ctx, interaction.user.id, buildQuizPrompt(topic, difficulty)));
    }
    if (!parsed) throw new VordcorError("quiz tidak bisa dibaca", "format", 502);

    const q = shuffleQuiz(parsed, ctx.random);
    const title = truncate(`Quiz: ${topic}`, 250);
    const message = await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(BRAND.color)
          .setTitle(title)
          .setDescription(questionText(q))
          .setFooter({ text: `Only ${truncate(interaction.user.displayName, 40)} can answer. You have 60 seconds.` }),
      ],
      components: [buttons(q)],
      allowedMentions: NO_MENTIONS,
    });

    let answered = false;
    const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, time: ANSWER_TIME_MS });

    collector.on("collect", async (click) => {
      try {
        if (click.user.id !== interaction.user.id) {
          await click.reply({ content: "This quiz belongs to someone else. Use /quiz to get your own.", flags: MessageFlags.Ephemeral });
          return;
        }
        if (answered) {
          await click.deferUpdate();
          return;
        }
        answered = true;
        const picked = Number(click.customId.split(":")[1]);
        const correct = picked === q.answer;
        const verdict = correct ? "✅ **Correct!**" : `❌ **Not quite.** The correct answer is **${LETTERS[q.answer]}**.`;
        await click.update({ embeds: [resultEmbed(q, title, verdict, correct ? 0x57f287 : 0xed4245)], components: [buttons(q, { picked })] });
        collector.stop("answered");
      } catch (err) {
        console.error("Tombol /quiz gagal:", (err as Error)?.message ?? err);
      }
    });

    collector.on("end", (_collected, reason) => {
      if (reason !== "time" || answered) return;
      const verdict = `⏰ **Time is up.** The correct answer is **${LETTERS[q.answer]}**.`;
      interaction
        .editReply({ embeds: [resultEmbed(q, title, verdict, 0x99aab5)], components: [buttons(q, {})] })
        .catch((err) => console.error("Gagal menutup /quiz:", (err as Error)?.message ?? err));
    });
  },
};
