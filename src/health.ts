export interface SiteCheck {
  level: "up" | "degraded" | "down";
  status?: number;
  ms: number;
  error?: string;
}

/** Cek apakah sebuah situs menjawab. 2xx/3xx = up, 4xx = degraded, 5xx / gagal / timeout = down. */
export async function checkSite(
  url: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}
): Promise<SiteCheck> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 8000);
  const started = Date.now();
  try {
    const res = await fetchImpl(url, { signal: controller.signal, redirect: "follow", headers: { "User-Agent": "VaeltrixLabs-DiscordBot/2.0" } });
    const ms = Date.now() - started;
    await res.body?.cancel().catch(() => undefined);
    const level = res.status < 400 ? "up" : res.status < 500 ? "degraded" : "down";
    return { level, status: res.status, ms };
  } catch (err) {
    const aborted = (err as { name?: string })?.name === "AbortError";
    return { level: "down", ms: Date.now() - started, error: aborted ? "timeout" : "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

export function describeCheck(c: SiteCheck): string {
  if (c.level === "up") return `✅ Operational (${c.ms} ms)`;
  if (c.level === "degraded") return `⚠️ Responded with HTTP ${c.status} (${c.ms} ms)`;
  return c.status ? `❌ HTTP ${c.status}` : `❌ Unreachable (${c.error ?? "error"})`;
}
