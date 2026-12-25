import type { Config } from "./config.js";

export interface ModelOption {
  key: string;
  label: string;
  id: string;
  provider: string;
}

/**
 * Pilihan model untuk /model. Pastikan API key penyedianya terpasang di VordcorGPT;
 * kalau tidak, VordcorGPT otomatis beralih ke model cadangan.
 * Maksimal 24 entri (Discord membatasi 25 pilihan, 1 dipakai untuk "default").
 */
export const MODEL_OPTIONS: readonly ModelOption[] = [
  { key: "gemini-flash", label: "Gemini 3.6 Flash", id: "gemini/gemini-3.6-flash", provider: "gemini" },
  { key: "llama-70b", label: "Llama 3.3 70B (Groq)", id: "groq/llama-3.3-70b-versatile", provider: "groq" },
  { key: "qwen-coder", label: "Qwen 2.5 Coder 32B", id: "openrouter/qwen/qwen-2.5-coder-32b-instruct", provider: "openrouter" },
  { key: "deepseek", label: "DeepSeek V3", id: "deepseek/deepseek-chat", provider: "deepseek" },
  // Model resmi Anthropic dan OpenAI dikunci di VordcorGPT; lewat BazaarLink tetap tersedia.
  { key: "gpt-4o", label: "GPT-4o (BazaarLink)", id: "bazaarlink/gpt-4o", provider: "bazaarlink" },
];

export const DEFAULT_MODEL_KEY = "default";

export interface ModelSelection {
  key: string;
  label: string;
  id: string;
  provider: string;
}

export function resolveModel(key: string | undefined, config: Pick<Config, "modelId" | "provider">): ModelSelection {
  const found = MODEL_OPTIONS.find((m) => m.key === key);
  if (found) return found;
  return { key: DEFAULT_MODEL_KEY, label: "Server default", id: config.modelId, provider: config.provider };
}
