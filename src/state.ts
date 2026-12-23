import type { Config } from "./config.js";
import { resolveModel, DEFAULT_MODEL_KEY, type ModelSelection } from "./models.js";
import type { ChatMessage } from "./vordcor.js";

export type CooldownGroup = "ai" | "image" | "feedback";

export interface BotStateOptions {
  maxConcurrent: number;
  historyTtlMs?: number;
  /** Jumlah pesan (user + assistant) yang diingat per pengguna. */
  historyMax?: number;
  now?: () => number;
}

export type Acquire = { ok: true } | { ok: false; reason: "busy" | "overloaded" };

const STORED_ANSWER_MAX = 1500;

export class BotState {
  private readonly lastUse = new Map<string, number>();
  private readonly busy = new Set<string>();
  private readonly models = new Map<string, string>();
  private readonly history = new Map<string, { messages: ChatMessage[]; updatedAt: number }>();
  private readonly now: () => number;
  private readonly historyTtlMs: number;
  private readonly historyMax: number;
  private readonly maxConcurrent: number;

  constructor(opts: BotStateOptions) {
    this.maxConcurrent = opts.maxConcurrent;
    this.historyTtlMs = opts.historyTtlMs ?? 30 * 60_000;
    this.historyMax = opts.historyMax ?? 6;
    this.now = opts.now ?? Date.now;
  }

  /** Satu permintaan AI aktif per pengguna, dan batas total permintaan bersamaan. */
  tryAcquire(userId: string): Acquire {
    if (this.busy.has(userId)) return { ok: false, reason: "busy" };
    if (this.busy.size >= this.maxConcurrent) return { ok: false, reason: "overloaded" };
    this.busy.add(userId);
    return { ok: true };
  }

  release(userId: string): void {
    this.busy.delete(userId);
  }

  cooldownRemaining(group: CooldownGroup, userId: string, cooldownMs: number): number {
    const last = this.lastUse.get(`${group}:${userId}`) ?? 0;
    return Math.max(0, last + cooldownMs - this.now());
  }

  markUsed(group: CooldownGroup, userId: string): void {
    this.lastUse.set(`${group}:${userId}`, this.now());
  }

  clearUsed(group: CooldownGroup, userId: string): void {
    this.lastUse.delete(`${group}:${userId}`);
  }

  getModel(userId: string, config: Pick<Config, "modelId" | "provider">): ModelSelection {
    return resolveModel(this.models.get(userId), config);
  }

  setModel(userId: string, key: string): void {
    if (key === DEFAULT_MODEL_KEY) this.models.delete(userId);
    else this.models.set(userId, key);
  }

  getHistory(userId: string): ChatMessage[] {
    const h = this.history.get(userId);
    if (!h) return [];
    if (this.now() - h.updatedAt > this.historyTtlMs) {
      this.history.delete(userId);
      return [];
    }
    return [...h.messages];
  }

  addExchange(userId: string, question: string, answer: string): void {
    const prev = this.getHistory(userId);
    const messages: ChatMessage[] = [
      ...prev,
      { role: "user", content: question },
      { role: "assistant", content: answer.slice(0, STORED_ANSWER_MAX) },
    ].slice(-this.historyMax) as ChatMessage[];
    // Pastikan riwayat selalu diawali pesan pengguna setelah dipotong.
    while (messages[0]?.role === "assistant") messages.shift();
    this.history.set(userId, { messages, updatedAt: this.now() });
  }

  clearHistory(userId: string): boolean {
    return this.history.delete(userId);
  }

  /** Buang data kedaluwarsa supaya memori tidak membengkak. Dipanggil berkala. */
  sweep(cooldownHorizonMs = 10 * 60_000): void {
    const now = this.now();
    for (const [k, v] of this.history) if (now - v.updatedAt > this.historyTtlMs) this.history.delete(k);
    for (const [k, t] of this.lastUse) if (now - t > cooldownHorizonMs) this.lastUse.delete(k);
  }
}
