const text = (err: unknown) => (err as Error)?.message ?? String(err);

/** Pesan yang bisa ditindaklanjuti saat bot gagal login. */
export function loginHint(err: unknown): string {
  const code = (err as { code?: unknown })?.code;
  const hint =
    code === "TokenInvalid"
      ? "DISCORD_TOKEN salah atau sudah di-reset! Salin token baru dari Developer Portal > Bot, tanpa tanda kutip atau spasi."
      : "Cek DISCORD_TOKEN dan koneksi hosting, lalu deploy ulang!";
  return `GAGAL LOGIN ke Discord: ${text(err)}\n${hint}`;
}

/** Pesan saat pendaftaran slash command ditolak. Bot tetap berjalan. */
export function registerHint(err: unknown): string {
  return `Slash command GAGAL didaftarkan: ${text(err)}\nCek DISCORD_CLIENT_ID (Application ID), DISCORD_GUILD_ID (ID server), dan pastikan bot sudah diundang dengan scope applications.commands.`;
}
