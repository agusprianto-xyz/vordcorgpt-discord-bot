import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { checkSite, describeCheck } from "../src/health.js";

function serve(handler: http.RequestListener): Promise<{ url: string; close: () => void }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => {
          server.closeAllConnections();
          server.close();
        },
      });
    });
  });
}

test("200 = up, 404 = degraded, 500 = down", async () => {
  for (const [code, level] of [[200, "up"], [404, "degraded"], [500, "down"]] as const) {
    const s = await serve((_, res) => res.writeHead(code).end("x"));
    try {
      const c = await checkSite(s.url);
      assert.equal(c.level, level);
      assert.equal(c.status, code);
    } finally {
      s.close();
    }
  }
});

test("timeout dan server mati dianggap down", async () => {
  const hang = await serve(() => {
    /* tidak membalas */
  });
  try {
    const c = await checkSite(hang.url, { timeoutMs: 150 });
    assert.equal(c.level, "down");
    assert.equal(c.error, "timeout");
  } finally {
    hang.close();
  }
  const dead = await checkSite("http://127.0.0.1:9/");
  assert.equal(dead.level, "down");
  assert.equal(dead.error, "unreachable");
});

test("describeCheck", () => {
  assert.match(describeCheck({ level: "up", status: 200, ms: 12 }), /✅.*12 ms/);
  assert.match(describeCheck({ level: "degraded", status: 403, ms: 5 }), /⚠️.*403/);
  assert.match(describeCheck({ level: "down", ms: 5, error: "timeout" }), /❌.*timeout/);
});
