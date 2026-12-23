import {
  MessageFlags,
  type ChatInputCommandInteraction,
  type Interaction,
  type ModalSubmitInteraction,
} from "discord.js";
import type { Command, Ctx } from "./commands/types.js";
import { friendlyMessage, VordcorError } from "./errors.js";
import { NO_MENTIONS } from "./reply.js";
import { formatDuration } from "./text.js";

type Respondable = ChatInputCommandInteraction | ModalSubmitInteraction;

async function ephemeral(interaction: Respondable, content: string): Promise<void> {
  try {
    await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: NO_MENTIONS });
  } catch (err) {
    console.error("Gagal membalas interaksi:", (err as Error)?.message ?? err);
  }
}

async function fail(interaction: Respondable, name: string, err: unknown): Promise<void> {
  if (!(err instanceof VordcorError)) console.error(`/${name} gagal:`, err);
  const content = `⚠️ ${friendlyMessage(err)}`;
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content, embeds: [], components: [], files: [], allowedMentions: NO_MENTIONS });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: NO_MENTIONS });
    }
  } catch (e) {
    console.error("Gagal mengirim pesan error:", (e as Error)?.message ?? e);
  }
}

function cooldownMsFor(command: Command, ctx: Ctx): number {
  switch (command.cooldown) {
    case "image":
      return ctx.config.imageCooldownMs;
    default:
      return ctx.config.cooldownMs;
  }
}

/** Pesan penolakan kalau command AI dipakai di channel yang tidak diizinkan, atau null kalau boleh. */
function channelRejection(ctx: Ctx, channelId: string | null): string | null {
  const { allowedChannels } = ctx.config;
  if (allowedChannels.size === 0 || (channelId && allowedChannels.has(channelId))) return null;
  return `This command can only be used in ${[...allowedChannels].map((id) => `<#${id}>`).join(", ")}.`;
}

function cooldownRejection(command: Command, ctx: Ctx, userId: string): string | null {
  const wait = ctx.state.cooldownRemaining(command.cooldown!, userId, cooldownMsFor(command, ctx));
  return wait > 0 ? `Please wait ${formatDuration(Math.ceil(wait / 1000))} before using this command again.` : null;
}

/**
 * Menjalankan command AI dengan semua penjagaan: channel, satu permintaan aktif per pengguna,
 * batas bersamaan, cooldown. Interaksi di-defer sebelum `run`.
 */
async function runGuarded(interaction: Respondable, command: Command, ctx: Ctx, run: () => Promise<void>): Promise<void> {
  const name = command.data.name;
  const rejected = channelRejection(ctx, interaction.channelId);
  if (rejected) return ephemeral(interaction, rejected);

  const userId = interaction.user.id;
  const group = command.cooldown!;

  const lock = ctx.state.tryAcquire(userId);
  if (!lock.ok) {
    return ephemeral(
      interaction,
      lock.reason === "busy"
        ? "Your previous request is still being processed. Please wait a moment."
        : "The bot is handling many requests right now. Please try again in a moment."
    );
  }

  try {
    const cooling = cooldownRejection(command, ctx, userId);
    if (cooling) return await ephemeral(interaction, cooling);

    ctx.state.markUsed(group, userId);
    try {
      await interaction.deferReply();
      await run();
    } catch (err) {
      ctx.state.clearUsed(group, userId); // permintaan gagal tidak dihitung cooldown
      await fail(interaction, name, err);
    }
  } finally {
    ctx.state.release(userId);
  }
}

export async function handleInteraction(interaction: Interaction, ctx: Ctx): Promise<void> {
  if (interaction.isChatInputCommand()) {
    const command = ctx.commands.find((c) => c.data.name === interaction.commandName);
    if (!command) return;
    const name = command.data.name;

    // Command biasa (info, status, pengaturan): langsung jalan.
    if (!command.cooldown) {
      try {
        await command.execute(interaction, ctx);
      } catch (err) {
        await fail(interaction, name, err);
      }
      return;
    }

    // Command AI yang membuka form: cek channel dan cooldown dulu supaya pengguna tidak mengisi form lalu ditolak.
    if (command.modal) {
      const rejected = channelRejection(ctx, interaction.channelId) ?? cooldownRejection(command, ctx, interaction.user.id);
      if (rejected) return ephemeral(interaction, rejected);
      try {
        await command.execute(interaction, ctx);
      } catch (err) {
        await fail(interaction, name, err);
      }
      return;
    }

    return runGuarded(interaction, command, ctx, () => command.execute(interaction, ctx));
  }

  if (interaction.isModalSubmit()) {
    const name = interaction.customId.split(":")[0];
    const command = ctx.commands.find((c) => c.data.name === name);
    if (!command?.handleModal) return;
    const handle = command.handleModal.bind(command);

    if (!command.cooldown) {
      try {
        await handle(interaction, ctx);
      } catch (err) {
        await fail(interaction, command.data.name, err);
      }
      return;
    }
    return runGuarded(interaction, command, ctx, () => handle(interaction, ctx));
  }
}
