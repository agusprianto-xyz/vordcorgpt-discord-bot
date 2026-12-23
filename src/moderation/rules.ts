import { readFile } from "node:fs/promises";
import {
  AutoModerationActionType,
  AutoModerationRuleEventType,
  AutoModerationRuleKeywordPresetType,
  AutoModerationRuleTriggerType,
  type AutoModerationRuleCreateOptions,
  type Guild,
} from "discord.js";
import type { Config } from "../config.js";
import { RULE_PREFIX } from "./auto.js";

export interface WordLists {
  promotion: string[];
  scams: string[];
  badWords: string[];
  allow: string[];
}

export function parseWordLists(raw: string): WordLists {
  const data = JSON.parse(raw.replace(/^\uFEFF/, "")) as Record<string, unknown>;
  const read = (key: keyof WordLists, max: number): string[] => {
    const list = data?.[key] ?? [];
    if (!Array.isArray(list)) throw new Error(`automod.json: "${key}" harus array teks`);
    const words = [...new Set(list.map((w) => (typeof w === "string" ? w.trim() : "")).filter(Boolean))];
    if (words.length > max) throw new Error(`automod.json: "${key}" maksimal ${max} entri`);
    const long = words.find((w) => w.length > 60);
    if (long) throw new Error(`automod.json: entri "${long.slice(0, 30)}..." lebih dari 60 karakter`);
    return words;
  };
  return { promotion: read("promotion", 1000), scams: read("scams", 1000), badWords: read("badWords", 1000), allow: read("allow", 100) };
}

export const loadWordLists = async (file: string): Promise<WordLists> => parseWordLists(await readFile(file, "utf8"));

/** Link undangan server lain (format regex Rust milik Discord). */
export const INVITE_REGEX = "(?i)(?:discord\\.(?:gg|io|me|li)|discord(?:app)?\\.com/invite|dsc\\.gg)/[a-z0-9-]+";

function ownInviteAllow(url: string | undefined): string[] {
  const match = url?.match(/(?:discord\.gg|discord\.com\/invite)\/([A-Za-z0-9-]+)/);
  return match ? [`*discord.gg/${match[1]}*`, `*discord.com/invite/${match[1]}*`].filter((s) => s.length <= 60) : [];
}

export function buildRules(lists: WordLists, config: Pick<Config, "serverInviteUrl" | "modLogChannelId">): AutoModerationRuleCreateOptions[] {
  const actions = (message: string) => [
    { type: AutoModerationActionType.BlockMessage, metadata: { customMessage: message } },
    ...(config.modLogChannelId
      ? [{ type: AutoModerationActionType.SendAlertMessage, metadata: { channel: config.modLogChannelId } }]
      : []),
  ];
  const base = { eventType: AutoModerationRuleEventType.MessageSend, enabled: true, reason: "/automod setup" };
  const keyword = (name: string, message: string, triggerMetadata: AutoModerationRuleCreateOptions["triggerMetadata"]) => ({
    ...base,
    name: RULE_PREFIX + name,
    triggerType: AutoModerationRuleTriggerType.Keyword,
    triggerMetadata: { ...triggerMetadata, allowList: [...lists.allow, ...ownInviteAllow(config.serverInviteUrl)].slice(0, 100) },
    actions: actions(message),
  });

  const rules: AutoModerationRuleCreateOptions[] = [
    keyword("Invites and promotion", "Advertising and server invites are not allowed here.", {
      keywordFilter: lists.promotion,
      regexPatterns: [INVITE_REGEX],
    }),
  ];
  if (lists.scams.length) rules.push(keyword("Scams and gambling", "Scam and gambling content is not allowed.", { keywordFilter: lists.scams }));
  if (lists.badWords.length) rules.push(keyword("Offensive language", "Please keep the chat respectful.", { keywordFilter: lists.badWords }));

  rules.push(
    {
      ...base,
      name: `${RULE_PREFIX}Discord safety presets`,
      triggerType: AutoModerationRuleTriggerType.KeywordPreset,
      triggerMetadata: {
        presets: [
          AutoModerationRuleKeywordPresetType.Profanity,
          AutoModerationRuleKeywordPresetType.SexualContent,
          AutoModerationRuleKeywordPresetType.Slurs,
        ],
        allowList: lists.allow,
      },
      actions: actions("That content is not allowed here."),
    },
    {
      ...base,
      name: `${RULE_PREFIX}Mention spam`,
      triggerType: AutoModerationRuleTriggerType.MentionSpam,
      triggerMetadata: { mentionTotalLimit: 5, mentionRaidProtectionEnabled: true },
      actions: actions("Please do not mass mention members."),
    },
    { ...base, name: `${RULE_PREFIX}Spam`, triggerType: AutoModerationRuleTriggerType.Spam, actions: actions("This looks like spam.") }
  );
  return rules;
}

export interface SetupResult {
  created: string[];
  updated: string[];
  failed: string[];
}

/** Membuat atau memperbarui aturan milik bot. Aturan buatan orang lain tidak disentuh. */
export async function applyRules(guild: Guild, rules: AutoModerationRuleCreateOptions[]): Promise<SetupResult> {
  const existing = await guild.autoModerationRules.fetch();
  const result: SetupResult = { created: [], updated: [], failed: [] };

  for (const rule of rules) {
    const label = rule.name.slice(RULE_PREFIX.length);
    const current = existing.find((r) => r.name === rule.name);
    try {
      if (current) {
        const { triggerType: _fixed, ...changes } = rule; // jenis pemicu tidak bisa diubah
        await current.edit(changes);
        result.updated.push(label);
      } else {
        await guild.autoModerationRules.create(rule);
        result.created.push(label);
      }
    } catch (err) {
      // Umumnya: batas jumlah aturan jenis ini sudah dipakai aturan lain di server.
      console.warn(`Aturan AutoMod "${label}" gagal:`, (err as Error)?.message ?? err);
      result.failed.push(label);
    }
  }
  return result;
}
