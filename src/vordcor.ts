import { VordcorError } from "./errors.js";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AskParams {
  messages: ChatMessage[];
  discordUserId: string;
  modelId: string;
  provider: string;
  timeoutMs?: number;
  /**
   * false = minta VordcorGPT tidak web search otomatis (untuk terjemahan, perbaikan kode, dll,
   * yang teksnya bisa mengandung kata pemicu seperti "update" atau "cari").
   */
  autoSearch?: boolean;
}

export interface ImageParams {
  prompt: string;
  discordUserId: string;
  timeoutMs?: number;
}

export interface GeneratedImage {
  data: Buffer;
  contentType: string;
  extension: string;
}

export interface VordcorApi {
  ask(params: AskParams): Promise<string>;
  image(params: ImageParams): Promise<GeneratedImage>;
}

export interface VordcorApiOptions {
  apiUrl: string;
  secret: string;
  fetchImpl?: typeof fetch;
  /** Host yang boleh diunduh gambarnya. Bawaan: penyedia gambar yang dipakai VordcorGPT. */
  allowedImageHosts?: readonly string[];
  maxImageBytes?: number;
}

const GUIDELINES =
  "You are answering inside Discord. Be concise and direct (about 1500 characters at most) unless detail is requested. " +
  "Use Discord Markdown (bold, lists, code blocks). Avoid tables and HTML.";

const IMAGE_URL = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/;
const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

function classify(status: number): VordcorError["kind"] {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "quota";
  if (status === 400 || status === 413 || status === 422) return "rejected";
  return "unavailable";
}

export function createVordcorApi(opts: VordcorApiOptions): VordcorApi {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const allowedHosts = opts.allowedImageHosts ?? ["image.pollinations.ai"];
  const maxImageBytes = opts.maxImageBytes ?? 8 * 1024 * 1024;

  /** POST ke /api/chat dan gabungkan semua `delta` dari stream SSE. */
  async function chat(body: Record<string, unknown>, discordUserId: string, timeoutMs: number): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      let res: Response;
      try {
        res = await fetchImpl(opts.apiUrl, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "x-bot-secret": opts.secret,
            "x-discord-user-id": discordUserId,
            // Teks bot berbahasa Inggris, jadi pesan error dari VordcorGPT juga diminta dalam bahasa Inggris.
            "x-vordcor-lang": "en",
          },
          body: JSON.stringify(body),
        });
      } catch (err) {
        const aborted = (err as { name?: string })?.name === "AbortError";
        throw new VordcorError(aborted ? "timeout" : "network error", "unavailable", aborted ? 504 : 502);
      }

      if (!res.ok) {
        let detail = "";
        try {
          const data = (await res.json()) as { error?: unknown };
          detail = typeof data?.error === "string" ? data.error : "";
        } catch {
          /* pakai pesan umum */
        }
        throw new VordcorError(detail || `HTTP ${res.status}`, classify(res.status), res.status);
      }
      if (!res.body) throw new VordcorError("empty body", "empty", 502);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let answer = "";
      let finished = false;

      const handleEvent = (block: string) => {
        for (const line of block.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") {
            finished = true;
            return;
          }
          try {
            const json = JSON.parse(payload) as { delta?: unknown };
            if (typeof json.delta === "string") answer += json.delta;
          } catch {
            /* baris rusak diabaikan */
          }
        }
      };

      try {
        while (!finished) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx: number;
          while ((idx = buffer.indexOf("\n\n")) !== -1) {
            handleEvent(buffer.slice(0, idx));
            buffer = buffer.slice(idx + 2);
            if (finished) break;
          }
        }
      } catch (err) {
        const aborted = (err as { name?: string })?.name === "AbortError";
        throw new VordcorError(aborted ? "timeout" : "stream error", "unavailable", aborted ? 504 : 502);
      }
      buffer += decoder.decode();
      if (!finished && buffer.trim()) handleEvent(buffer);

      const text = answer.trim();
      if (!text) throw new VordcorError("empty answer", "empty", 502);
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ask({ messages, discordUserId, modelId, provider, timeoutMs = 120_000, autoSearch = true }) {
      return chat(
        {
          messages,
          modelId,
          provider,
          mode: "single-model",
          customSystemPrompt: GUIDELINES,
          enableWebSearch: false,
          ...(autoSearch ? {} : { skipWebSearch: true }),
        },
        discordUserId,
        timeoutMs
      );
    },

    async image({ prompt, discordUserId, timeoutMs = 90_000 }) {
      // VordcorGPT menangani "/image <prompt>" sendiri dan membalas markdown berisi URL gambar.
      const markdown = await chat({ messages: [{ role: "user", content: `/image ${prompt}` }] }, discordUserId, timeoutMs);
      const url = IMAGE_URL.exec(markdown)?.[1];
      if (!url) throw new VordcorError("no image url", "empty", 502);

      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        throw new VordcorError("bad image url", "unavailable", 502);
      }
      if (parsed.protocol !== "https:" || !allowedHosts.includes(parsed.hostname)) {
        throw new VordcorError("image host not allowed", "unavailable", 502);
      }

      // Bot mengunduh sendiri lalu melampirkan file, karena Discord sering gagal memuat gambar yang baru dibuat.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        let res: Response;
        try {
          res = await fetchImpl(parsed, { signal: controller.signal });
        } catch {
          throw new VordcorError("image download failed", "unavailable", 502);
        }
        if (!res.ok) throw new VordcorError(`image HTTP ${res.status}`, "unavailable", 502);

        const contentType = (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
        if (!contentType.startsWith("image/")) throw new VordcorError("not an image", "unavailable", 502);
        const declared = Number(res.headers.get("content-length") ?? 0);
        if (declared > maxImageBytes) throw new VordcorError("image too large", "unavailable", 502);

        let data: Buffer;
        try {
          data = Buffer.from(await res.arrayBuffer());
        } catch {
          throw new VordcorError("image download failed", "unavailable", 502);
        }
        if (data.length === 0 || data.length > maxImageBytes) throw new VordcorError("bad image size", "unavailable", 502);
        return { data, contentType, extension: EXTENSIONS[contentType] ?? "png" };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
