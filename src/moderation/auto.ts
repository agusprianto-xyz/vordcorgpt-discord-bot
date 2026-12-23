import { AutoModerationActionType, type AutoModerationActionExecution } from "discord.js";
import type { Ctx } from "../commands/types.js";
import { findMember, issueWarning } from "./service.js";

/** Nama aturan buatan bot diawali ini. Hanya aturan tersebut yang menghasilkan peringatan otomatis. */
export const RULE_PREFIX = "Vaeltrix: ";

const DEDUPE_MS = 10_000;

export function createAutomodHandler(ctx: Ctx, now: () => number = Date.now) {
  const recent = new Map<string, number>();

  return async function handle(execution: AutoModerationActionExecution): Promise<void> {
    if (!ctx.config.automodAutoWarn) return;
    if (execution.action.type !== AutoModerationActionType.BlockMessage) return;
    const { guild, userId, ruleId } = execution;
    if (guild.id !== ctx.config.guildId) return;

    // Satu pesan bisa melanggar beberapa aturan sekaligus: hitung satu kali.
    const time = now();
    if (time - (recent.get(userId) ?? -Infinity) < DEDUPE_MS) return;
    recent.set(userId, time);
    for (const [id, at] of recent) if (time - at >= DEDUPE_MS) recent.delete(id);

    const rule = await guild.autoModerationRules.fetch(ruleId);
    if (!rule.name.startsWith(RULE_PREFIX)) return;

    const member = await findMember(guild, userId);
    if (!member || member.user.bot) return;
    await issueWarning(ctx, guild, { user: member.user, member }, "automod", `Blocked by AutoMod (${rule.name.slice(RULE_PREFIX.length)})`);
  };
}
