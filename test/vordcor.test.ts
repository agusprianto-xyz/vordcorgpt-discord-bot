import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { VordcorError } from "../src/errors.js";
import { createVordcorApi } from "../src/vordcor.js";

const SECRET = "rahasia-tes";
const USER = "123456789012345678";
const API = "https://vordcor.example/api/chat";
const base = { discordUserId: USER, modelId: "gemini/gemini-3.6-flash", provider: "gemini" };

const sse = (...events: string[]) =>
  new Response(events.join(""), { status: 200, headers: { "Content-Type": "text/event-stream" } });
const delta = (t: string) => `data: ${JSON.stringify({ delta: t })}\n\n`;

function fakeFetch(routes: Record<string, (req: { url: string; init?: RequestInit }) => Response | Promise<Response>>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const handler = routes[new URL(url).origin] ?? routes[url];
    if (!handler) throw new Error(`tidak ada route untuk ${url}`);
    return handler({ url, init });
  }) as typeof fetch;
  return { impl, calls };
}

test("ask: menggabungkan delta, mengabaikan meta/thinking, mengirim header dan body yang benar", async () => {
  const f = fakeFetch({
    [API]: () =>
      sse('data: {"meta":{"thinking":false}}\n\n', 'data: {"thinking":"mikir"}\n\n', delta("Halo "), delta("dunia"), "data: [DONE]\n\n"),
  });
  const api = createVordcorApi({ apiUrl: API, secret: SECRET, fetchImpl: f.impl });
  const text = await api.ask({ ...base, messages: [{ role: "user", content: "Siapa kamu?" }] });
  assert.equal(text, "Halo dunia");

  const init = f.calls[0]!.init!;
  const headers = init.headers as Record<string, string>;
  assert.equal(headers["x-bot-secret"], SECRET);
  assert.equal(headers["x-discord-user-id"], USER);
  const body = JSON.parse(String(init.body));
  assert.equal(body.messages.at(-1).content, "Siapa kamu?");
  assert.equal(body.modelId, "gemini/gemini-3.6-flash");
  assert.equal(body.mode, "single-model");
  assert.equal(body.enableWebSearch, false);
});

test("ask: event SSE yang terpotong di tengah tetap terbaca (server HTTP sungguhan)", async () => {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write('data: {"delta":"Halo ');
      setTimeout(() => {
        res.write('dunia"}\n\n');
        res.end("data: [DONE]\n\n");
      }, 20);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  try {
    const api = createVordcorApi({ apiUrl: `http://127.0.0.1:${port}/api/chat`, secret: SECRET });
    assert.equal(await api.ask({ ...base, messages: [{ role: "user", content: "x" }] }), "Halo dunia");
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("ask: kode status dipetakan ke jenis error yang tepat, secret tidak bocor", async () => {
  const cases: [number, string][] = [[401, "auth"], [403, "auth"], [429, "quota"], [400, "rejected"], [500, "unavailable"], [503, "unavailable"]];
  for (const [status, kind] of cases) {
    const f = fakeFetch({ [API]: () => new Response(JSON.stringify({ error: "pesan server" }), { status }) });
    const api = createVordcorApi({ apiUrl: API, secret: SECRET, fetchImpl: f.impl });
    await assert.rejects(api.ask({ ...base, messages: [{ role: "user", content: "x" }] }), (e: unknown) => {
      return e instanceof VordcorError && e.kind === kind && e.status === status && !e.message.includes(SECRET);
    });
  }
});

test("ask: jawaban kosong, jaringan mati, dan timeout", async () => {
  const empty = createVordcorApi({ apiUrl: API, secret: SECRET, fetchImpl: fakeFetch({ [API]: () => sse("data: [DONE]\n\n") }).impl });
  await assert.rejects(empty.ask({ ...base, messages: [{ role: "user", content: "x" }] }), (e: unknown) => e instanceof VordcorError && e.kind === "empty");

  const dead = createVordcorApi({ apiUrl: API, secret: SECRET, fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch });
  await assert.rejects(dead.ask({ ...base, messages: [{ role: "user", content: "x" }] }), (e: unknown) => e instanceof VordcorError && e.kind === "unavailable" && e.status === 502);

  const hang = createVordcorApi({
    apiUrl: API,
    secret: SECRET,
    fetchImpl: ((_: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))))) as typeof fetch,
  });
  await assert.rejects(
    hang.ask({ ...base, messages: [{ role: "user", content: "x" }], timeoutMs: 100 }),
    (e: unknown) => e instanceof VordcorError && e.status === 504
  );
});

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const imageMarkdown = (url: string) => sse(delta(`Berikut gambarnya:\n\n![AI Generated Image](${url})`), "data: [DONE]\n\n");

test("image: mengunduh gambar dari host yang diizinkan dan mengembalikan buffer", async () => {
  const imgUrl = "https://image.pollinations.ai/prompt/kucing?width=1024";
  const f = fakeFetch({
    [API]: () => imageMarkdown(imgUrl),
    "https://image.pollinations.ai": () => new Response(PNG, { status: 200, headers: { "content-type": "image/png" } }),
  });
  const api = createVordcorApi({ apiUrl: API, secret: SECRET, fetchImpl: f.impl });
  const img = await api.image({ prompt: "kucing lucu", discordUserId: USER });
  assert.equal(img.extension, "png");
  assert.equal(img.contentType, "image/png");
  assert.ok(img.data.equals(PNG));
  const body = JSON.parse(String(f.calls[0]!.init!.body));
  assert.equal(body.messages[0].content, "/image kucing lucu");
});

test("image: host di luar daftar izin tidak pernah diunduh (cegah SSRF)", async () => {
  for (const evil of ["https://evil.example/x.png", "http://image.pollinations.ai/x.png", "https://169.254.169.254/latest/meta-data"]) {
    const f = fakeFetch({ [API]: () => imageMarkdown(evil) });
    const api = createVordcorApi({ apiUrl: API, secret: SECRET, fetchImpl: f.impl });
    await assert.rejects(api.image({ prompt: "x", discordUserId: USER }), VordcorError);
    assert.equal(f.calls.length, 1, `hanya panggilan chat yang boleh terjadi untuk ${evil}`);
  }
});

test("image: bukan gambar, terlalu besar, tanpa URL, dan penolakan moderasi", async () => {
  const imgUrl = "https://image.pollinations.ai/prompt/x";
  const mk = (img: () => Response, chat: () => Response = () => imageMarkdown(imgUrl)) =>
    createVordcorApi({ apiUrl: API, secret: SECRET, maxImageBytes: 100, fetchImpl: fakeFetch({ [API]: chat, "https://image.pollinations.ai": img }).impl });

  await assert.rejects(mk(() => new Response("<html>", { headers: { "content-type": "text/html" } })).image({ prompt: "x", discordUserId: USER }), VordcorError);
  await assert.rejects(mk(() => new Response(Buffer.alloc(500), { headers: { "content-type": "image/png" } })).image({ prompt: "x", discordUserId: USER }), VordcorError);
  await assert.rejects(mk(() => new Response("x", { status: 500 })).image({ prompt: "x", discordUserId: USER }), VordcorError);
  await assert.rejects(
    mk(() => new Response(PNG), () => sse(delta("Maaf, tidak ada gambar."), "data: [DONE]\n\n")).image({ prompt: "x", discordUserId: USER }),
    (e: unknown) => e instanceof VordcorError && e.kind === "empty"
  );
  await assert.rejects(
    mk(() => new Response(PNG), () => new Response(JSON.stringify({ error: "Konten ditolak." }), { status: 400 })).image({ prompt: "x", discordUserId: USER }),
    (e: unknown) => e instanceof VordcorError && e.kind === "rejected" && e.message === "Konten ditolak."
  );
});
