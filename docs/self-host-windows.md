# Menjalankan tapabsen di PC Windows kantor (tanpa Vercel)

Aplikasi berjalan di PC Windows yang sama dengan jembatan mesin absensi. Dari
internet, aplikasi dibuka lewat **Cloudflare Tunnel** (gratis), jadi tidak perlu
membuka port router atau punya IP publik. Database tetap di Supabase.

```
HP karyawan ──https──▶ Cloudflare ──tunnel──▶ PC kantor (127.0.0.1:3000) ──▶ Supabase
mesin absensi ──LAN──▶ jembatan (PC yang sama) ──▶ 127.0.0.1:3000
```

Contoh di panduan ini memakai alamat `absen.domainanda.id`. Ganti dengan
subdomain dan domain Anda.

Yang perlu disiapkan:

- PC Windows kantor yang menyala 24 jam. Installer jembatan sudah mencegah PC tidur.
- Domain dari Rumahweb, dengan akses ke clientzone Rumahweb.
- Akun Cloudflare gratis.
- **Node.js LTS** di PC itu, dari <https://nodejs.org>. Pilih installer Windows, lalu klik Next sampai selesai.

---

## 1. Pindahkan DNS domain ke Cloudflare

Cloudflare Tunnel hanya bisa dipakai kalau DNS domainnya dikelola Cloudflare.

1. Daftar atau masuk di <https://dash.cloudflare.com>, lalu klik **Add a domain**.
   Isi domain Anda dan pilih paket **Free**.
2. Cloudflare menyalin record DNS yang sudah ada. **Periksa daftarnya**,
   terutama kalau domain dipakai untuk website atau email di Rumahweb.
   Record `MX`, `A` dan `TXT` yang sudah ada harus tetap ada, supaya email dan
   website lama tidak mati.
3. Cloudflare memberi **2 nameserver**, misalnya `xxx.ns.cloudflare.com`.
4. Masuk ke clientzone Rumahweb → **Domain** → pilih domain → **Nameserver**
   (Ubah Nameserver). Ganti semua nameserver dengan 2 nameserver dari
   Cloudflare, lalu simpan.
5. Tunggu sampai Cloudflare menandai domain **Active**. Biasanya beberapa
   menit, paling lama 24 jam. Cloudflare juga mengirim email saat domain aktif.

## 2. Salin kode aplikasi ke PC

Taruh kode di folder **tanpa spasi**, misalnya `C:\tapabsen`. Pilih salah satu cara:

- **Dengan Git** (disarankan, karena update cukup `git pull`): pasang Git dari
  <https://git-scm.com>, lalu jalankan:
  `git clone https://github.com/rahmatiqbal13/Absensi.git C:\tapabsen`
  Masuk dengan akun GitHub kalau diminta.
- **Tanpa Git:** di GitHub, klik Code → Download ZIP, lalu ekstrak ke `C:\tapabsen`.

## 3. Buat file `.env.production.local`

File ini berisi kunci rahasia, jadi jangan dikirim lewat chat atau email.

1. Di Vercel, buka **tapabsen → Settings → Environment Variables**
   (environment **Production**). Halaman ini tetap bisa dibuka walaupun akun dijeda.
2. Buat file `C:\tapabsen\.env.production.local` dengan Notepad. Pilih "All
   files" saat menyimpan, supaya tidak tersimpan sebagai `.txt`. Salin nilai dari Vercel:

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
NEXT_PUBLIC_APP_URL=https://absen.domainanda.id
CRON_SECRET=...
MESIN_ABSENSI_TOKEN=...
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=...
RESEND_API_KEY=...
EMAIL_FROM=...
NEXT_PUBLIC_SENTRY_DSN=...
KIOSK_FRAME_ANCESTORS=...
```

Isi `NEXT_PUBLIC_APP_URL` dengan **alamat baru**, bukan alamat vercel.app. Variabel yang
tidak ada di Vercel boleh dilewati. `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` dan
`SENTRY_PROJECT` tidak perlu diisi.

## 4. Pasang server

Buka **PowerShell sebagai Administrator** (klik kanan Start → Terminal (Admin)), lalu jalankan:

```powershell
cd C:\tapabsen
powershell -ExecutionPolicy Bypass -File scripts\self-host\pasang-server.ps1
```

Proses pertama makan waktu beberapa menit (install dan build). Kalau berhasil,
muncul tulisan hijau **"Selesai: tapabsen jalan di http://127.0.0.1:3000"**.
Coba buka alamat itu di browser PC.

Skrip ini membuat dua task di Task Scheduler:

- `tapabsen-server` menjalankan aplikasi sejak PC menyala, tanpa perlu login,
  dan menghidupkannya lagi kalau mati.
- `tapabsen-libur` menyinkronkan hari libur nasional tiap Senin pukul 03.00.

Log aplikasi ada di `C:\ProgramData\tapabsen-server\server.log`.

## 5. Buat Cloudflare Tunnel

1. Buka <https://one.dash.cloudflare.com>, lalu pilih **Networks → Tunnels →
   Create a tunnel**. Pilih **Cloudflared**, beri nama `tapabsen`, lalu klik Save.
2. Pilih sistem operasi **Windows**. Unduh installer `cloudflared` dari tautan
   di halaman itu dan pasang.
3. Salin perintah `cloudflared.exe service install eyJ...` yang tampil, lalu
   jalankan di PowerShell (Admin). Tunggu sampai status tunnel di halaman itu
   menjadi **Connected**. Token itu rahasia, jadi jangan dibagikan.
4. Klik Next. Di bagian **Public Hostname**, isi:
   - Subdomain: `absen`
   - Domain: domain Anda
   - Service Type: `HTTP`
   - URL: `127.0.0.1:3000`

   Lalu simpan.
5. Buka `https://absen.domainanda.id` dari HP memakai data seluler, bukan Wi-Fi
   kantor, untuk memastikan aplikasi bisa dibuka dari luar.

`cloudflared` terpasang sebagai Windows service, jadi ikut menyala otomatis
setelah PC restart.

## 6. Arahkan semuanya ke alamat baru

1. **Login Supabase:** buka dashboard Supabase → **Authentication → URL Configuration**.
   Ganti *Site URL* menjadi `https://absen.domainanda.id`, lalu tambahkan
   `https://absen.domainanda.id/**` di *Redirect URLs*.
2. **Jadwal otomatis Supabase** (pengingat absen, tarik data mesin, dan lainnya):
   di Supabase → **SQL Editor**, jalankan:

   ```sql
   select vault.update_secret(
     (select id from vault.secrets where name = 'app_url'),
     'https://absen.domainanda.id'
   );
   ```

3. **Jembatan mesin:** jembatan ada di PC yang sama, jadi bisa langsung memakai alamat lokal.
   Edit `C:\ProgramData\tapabsen-bridge\bridge.env` dan ubah barisnya menjadi
   `APP_URL=http://127.0.0.1:3000`. Lalu restart jembatan di PowerShell (Admin):

   ```powershell
   Stop-ScheduledTask tapabsen-mesin-bridge; Start-ScheduledTask tapabsen-mesin-bridge
   ```

   Periksa log jembatan. Scan yang tertahan selama akun Vercel dijeda akan terkirim,
   ditandai baris `Terkirim … scan`.
4. **TV kiosk:** ganti alamatnya menjadi `https://absen.domainanda.id/kiosk/<kunci>`.
   Lakukan hal yang sama untuk embed di SIMDIR. Kalau SIMDIR memakai embed,
   pastikan `KIOSK_FRAME_ANCESTORS` sudah terisi.
5. **Karyawan:** beri tahu alamat baru. Karena domainnya berbeda, mereka perlu
   **login ulang**, **mengaktifkan notifikasi lagi**, dan menambahkan ulang aplikasi ke layar utama HP.

## Update aplikasi

Setelah ada perubahan di GitHub, jalankan di PowerShell (Admin):

```powershell
cd C:\tapabsen
git pull
powershell -ExecutionPolicy Bypass -File scripts\self-host\pasang-server.ps1
```

Aplikasi tidak bisa dibuka selama 1–3 menit saat build berjalan.

## Kalau ada masalah

| Gejala | Periksa |
|---|---|
| `https://absen...` error 502 / 1033 | Server tidak berjalan. Buka log `C:\ProgramData\tapabsen-server\server.log`, lalu jalankan `Start-ScheduledTask tapabsen-server` |
| Tunnel tidak Connected | `Get-Service cloudflared`, lalu `Restart-Service cloudflared` |
| Login berputar kembali ke halaman login | Supabase *Site URL* / *Redirect URLs* (langkah 6.1) dan `NEXT_PUBLIC_APP_URL` |
| Pengingat / tarik mesin otomatis tidak jalan | Vault `app_url` (langkah 6.2) |
| Mengubah `.env.production.local` | Jalankan ulang `pasang-server.ps1`, karena nilai `NEXT_PUBLIC_*` ikut dibakukan saat build |

Kalau PC mati atau internet kantor putus, aplikasi ikut tidak bisa dibuka. Scan
sidik jari tetap aman: mesin dan jembatan menyimpannya, lalu mengirimnya setelah aplikasi hidup lagi.
