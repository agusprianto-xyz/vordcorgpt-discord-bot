# Bot Discord VaeltrixLabs (TypeScript)

Bot untuk server **Vaeltrix & Vordcor Arena**, ditenagai VordcorGPT. Memakai slash command, jadi tidak butuh intent khusus
(tanpa Message Content Intent).

## Command (35)

Tanda * = command AI: hanya di channel `ALLOWED_CHANNEL_IDS` (kalau diisi) dan punya cooldown.

| Command | Fungsi |
| --- | --- |
| `/ask` * | Tanya VordcorGPT. Bot mengingat 3 pertanyaan terakhir per pengguna (30 menit). |
| `/image` * | Buat gambar dengan AI, dikirim sebagai lampiran. |
| `/translate` * | Terjemahkan teks ke 15 bahasa. |
| `/summarize` * | Ringkas teks: poin-poin, satu paragraf, atau detail. |
| `/rewrite` * | Tulis ulang teks: formal, santai, ramah, ringkas, persuasif, sederhana. |
| `/explain-code` * | Form untuk menempel kode, dijelaskan langkah demi langkah. |
| `/fix-code` * | Form kode + pesan error, dibalas perbaikan. |
| `/prompt-helper` * | Ubah ide kasar jadi prompt yang bagus. |
| `/model` | Lihat atau ganti model AI. |
| `/reset` | Hapus konteks percakapan. |
| `/quiz` * | Kuis pilihan ganda buatan AI, tombol A-D, 60 detik. |
| `/joke` * | Lelucon ringan (Inggris atau Indonesia). |
| `/tip` * | Tips AI, coding, produktivitas, keamanan. Bisa juga otomatis harian. |
| `/poll` | Poll asli Discord, 2-10 pilihan. |
| `/feedback` | Form saran / bug / pertanyaan, masuk ke channel tim. |
| `/invite` | Link undangan server dan tambah bot. |
| `/about` | Info VaeltrixLabs dan produknya. |
| `/changelog` | Update produk dari `changelog.json`. |
| `/status` | Cek bot dan apakah situs VordcorGPT / VaeltrixAI merespons. |
| `/serverinfo` | Info server. |
| `/userinfo` | Info member. |
| `/support` | Cara minta bantuan dan kontak. |
| `/ping` | Waktu respons bot. |
| `/help` | Daftar command. |
| `/announce` | **Staff** (Manage Server): kirim pengumuman rapi lewat form. |
| `/clear` | **Staff** (Manage Messages): hapus 1-100 pesan terbaru. |

Teks bot memakai bahasa Inggris formal sesuai aturan server; jawaban AI mengikuti bahasa penanya.

## Moderasi

| Command | Fungsi | Izin yang dibutuhkan staff |
| --- | --- | --- |
| `/warn`, `/warnings`, `/unwarn` | Beri, lihat, hapus peringatan | Moderate Members |
| `/mute`, `/unmute` | Timeout (5 menit sampai 28 hari) | Moderate Members |
| `/kick` | Keluarkan member | Kick Members |
| `/ban`, `/unban` | Ban (opsional hapus pesan 1/7 hari) | Ban Members |
| `/automod setup\|status\|disable` | Aturan AutoMod resmi Discord | Manage Server |

`/automod setup` membuat aturan: undangan server lain dan promosi, scam dan judi online, kata kasar, preset Discord
(umpatan, konten seksual, hinaan), spam mention, dan spam. Pesan diblokir oleh Discord sendiri (tetap jalan walau bot mati),
tanpa Message Content Intent. Daftar kata ada di `automod.json`; setelah diedit jalankan `/automod setup` lagi.

Wajib diperhatikan:
- Role bot harus **di atas** role member yang mau ditindak.
- Server Community mewajibkan **2FA** pada akun pemilik bot untuk tindakan moderasi.
- Member dengan Manage Server atau Administrator kebal AutoMod. Tes pakai akun biasa.
- Filter kata tidak sempurna: ejaan yang diakali bisa lolos, dan salah blokir bisa terjadi.
- Data peringatan ada di `data/moderation.json`. Di Railway pasang **Volume** di `/data` dan isi
  `MODERATION_FILE=/data/moderation.json` serta `STATE_FILE=/data/state.json`, kalau tidak riwayat hilang tiap redeploy.
- `WARN_TIMEOUTS=off` mematikan timeout otomatis.

## 1. Siapkan VordcorGPT dulu

Akses bot sudah terpasang di kode `VordcorGPT-tahap7-bot.zip` (`lib/bot-auth.ts`, `middleware.ts`, `app/api/chat/route.ts`).

1. Buat rahasia: `openssl rand -hex 32` (atau string acak panjang apa saja).
2. Vercel -> Project Settings -> Environment Variables -> `DISCORD_BOT_SECRET` = rahasia tadi.
3. Deploy VordcorGPT versi tersebut.

Tanpa `DISCORD_BOT_SECRET`, akses bot otomatis mati.

## 2. Buat aplikasi bot di Discord

1. https://discord.com/developers/applications -> **New Application**.
2. Tab **Bot** -> **Reset Token** -> simpan token (RAHASIA).
3. Salin **Application ID** dari tab General Information.
4. Undang bot lewat link ini (ganti `CLIENT_ID`). Kalau bot sudah pernah diundang, buka lagi link ini untuk menambah izin:

   `https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot%20applications.commands&permissions=564049465175142`

   Izinnya: View Channels, Send Messages, Embed Links, Attach Files, Add Reactions, Read Message History,
   Manage Messages, Create Polls, Moderate Members, Kick Members, Ban Members, Manage Server (untuk AutoMod).
   Bukan Administrator. Kalau `/announce` mau dipakai dengan ping, beri juga **Mention Everyone** di channel pengumuman.
5. Channel tujuan `/feedback`, `/announce`, dan tip harian harus bisa dilihat dan dikirimi pesan oleh bot
   (cek izin channel privat atau read-only).

## 3. Jalankan bot

Butuh Node.js 20.12 atau lebih baru.

```bash
npm install
cp .env.example .env     # lalu isi nilainya (file .env dibaca otomatis)
npm run build
npm run register         # daftarkan command ke server (ulangi setiap command berubah)
npm start
```

Isi minimal `.env`: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`, `DISCORD_BOT_SECRET` (sama persis dengan di Vercel).
Disarankan: `ALLOWED_CHANNEL_IDS`, tiga channel feedback, dan `ANNOUNCEMENT_CHANNEL_ID`. Penjelasan ada di `.env.example`.
ID channel: aktifkan Developer Mode, lalu tekan lama / klik kanan channel -> Copy Channel ID.

Mode pengembangan: `npm run dev`.

## Changelog

Isi `changelog.json` (contoh format di `changelog.example.json`). Berubah langsung, tanpa restart.
Selama isinya `[]`, `/changelog` menjawab belum ada catatan.

```json
[{ "date": "2026-12-01", "product": "VordcorGPT", "version": "1.2.0", "changes": ["..."] }]
```

## Tip harian

Isi `DAILY_TIP_CHANNEL_ID`. Dikirim sekali sehari mulai jam `DAILY_TIP_HOUR_UTC`; kalau bot mati di jam itu, dikirim saat
hidup lagi di hari yang sama. Saat pertama diaktifkan dan jamnya sudah lewat, langsung terkirim.
Tanggal terakhir disimpan di `data/state.json`; hosting yang menghapus disk saat redeploy bisa membuat tip terkirim dua kali
pada hari itu.

## Hosting

Bot harus berjalan terus, jadi **tidak bisa di Vercel**. Pakai VPS kecil, Railway, Render, atau komputer yang menyala
24 jam; cek dulu batas paket gratis masing-masing karena sering berubah. Di hosting, isi variabel lewat menu
Environment Variables. Build: `npm install && npm run build`. Start: `npm start`. Jalankan satu instance saja.

## Keamanan dan batasan

- Token bot dan `DISCORD_BOT_SECRET` jangan dibagikan atau di-commit. Kalau bocor, reset token / ganti secret.
- Jawaban AI dan isi form tidak bisa memicu mention. Satu-satunya pengecualian: `/announce` dengan opsi ping, oleh staff
  yang punya izin Mention Everyone.
- `/announce`, `/clear`, `/poll` mengecek ulang izin pengguna di bot, tidak hanya mengandalkan pengaturan Discord.
- Kuota VordcorGPT (50 per hari) dihitung per pengguna Discord. `/quiz` kadang memakai 2 kuota (mengulang kalau jawaban AI rusak).
- Jawaban AI bisa salah, termasuk kunci jawaban `/quiz`.
- Riwayat percakapan, pilihan `/model`, dan cooldown disimpan di memori, jadi hilang saat bot restart.

## Tes

```bash
npm test
npm run typecheck
```
