import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../src/config.js";

test("loadConfig membaca .env di folder kerja, nilai lingkungan tidak ditimpa, daftar channel dan detik terurai", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bot-env-"));
  fs.writeFileSync(
    path.join(dir, ".env"),
    [
      "DISCORD_TOKEN=tok",
      "DISCORD_CLIENT_ID=111",
      "DISCORD_GUILD_ID=222",
      "DISCORD_BOT_SECRET=dari-file",
      "ALLOWED_CHANNEL_IDS= 1 , 2,,3 ",
      "COOLDOWN_SECONDS=5",
      "IMAGE_COOLDOWN_SECONDS=abc",
      "MAX_CONCURRENT=0",
      "",
    ].join("\n")
  );
  const cwd = process.cwd();
  process.env.DISCORD_BOT_SECRET = "dari-lingkungan";
  process.chdir(dir);
  try {
    const c = loadConfig();
    assert.equal(c.token, "tok");
    assert.equal(c.secret, "dari-lingkungan", "variabel lingkungan menang atas file .env");
    assert.deepEqual([...c.allowedChannels], ["1", "2", "3"]);
    assert.equal(c.cooldownMs, 5000);
    assert.equal(c.imageCooldownMs, 60_000, "nilai tidak valid jatuh ke bawaan");
    assert.equal(c.maxConcurrent, 5, "nilai tidak valid jatuh ke bawaan");
    assert.equal(c.apiUrl, "https://vordcorgpt.vercel.app/api/chat");
    assert.equal(c.modelId, "gemini/gemini-3.6-flash");
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
