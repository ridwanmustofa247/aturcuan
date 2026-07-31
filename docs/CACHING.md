# Cache AturCuan dengan Valkey

AturCuan memakai dua lapisan cache:

1. TanStack Query menyimpan hasil sementara di memori tab browser. Data tidak
   dipersistenkan ke local storage dan dibersihkan saat pengguna atau perusahaan
   aktif berubah.
2. Valkey menyimpan hasil agregat server per perusahaan. Database PostgreSQL
   tetap menjadi sumber data utama.
3. Query harga dan konfigurasi paket pada landing page `/` disimpan di Valkey
   selama maksimal 5 menit. Perubahan dari admin langsung menginvalidasi cache.
   HTML landing page tetap dirender per request karena CSP memakai nonce unik;
   ini mencegah nonce script yang sudah usang merusak atau melemahkan halaman.

Yang di-cache di server adalah:

- dashboard, laporan, rekening beserta insight, anggaran, dan kapabilitas paket;
- daftar transaksi (termasuk variasi filter bulan);
- utang dan piutang;
- daftar serta ringkasan invoice;
- daftar payroll;
- ringkasan inventori dan riwayat pergerakan stok; serta
- overview dan analytics marketplace.

TTL data aplikasi maksimalnya 30 detik, sedangkan data paket publik di landing
page maksimal 5 menit. Mutasi keuangan umum menaikkan revisi perusahaan,
sedangkan invoice, payroll, inventori, dan marketplace memiliki revisi domain
sendiri agar perubahan pada satu area tidak membuang seluruh cache. Request
berikutnya setelah mutasi selalu menggunakan revisi baru. Cache bersifat
fail-open: gangguan Valkey tidak boleh menggagalkan baca atau tulis data bisnis.

## Pemasangan di VPS Ubuntu/Debian

Instal paket resmi distro:

```bash
sudo apt update
sudo apt install valkey
```

Nama file konfigurasi dan unit systemd dapat sedikit berbeda antar versi.
Temukan keduanya sebelum mengubah konfigurasi:

```bash
dpkg -L valkey | grep 'valkey.conf'
systemctl list-unit-files | grep valkey
```

Di `valkey.conf`, gunakan konfigurasi khusus cache satu VPS berikut:

```conf
bind 127.0.0.1 ::1
protected-mode yes
port 6379

aclfile /etc/valkey/users.acl

maxmemory 256mb
maxmemory-policy volatile-lru

save ""
appendonly no
```

`volatile-lru` hanya mengusir entry agregat yang memiliki TTL. Kunci revisi
invalidasi tidak memiliki TTL, sehingga tidak boleh diusir lebih dulu dan
menghidupkan kembali hasil lama. Persistence sengaja dimatikan karena semua isi
cache dapat dibangun ulang dari PostgreSQL.

Buat password panjang:

```bash
openssl rand -hex 32
```

Lalu buat `/etc/valkey/users.acl` dengan permission yang hanya dapat dibaca
administrator dan service Valkey:

```conf
user default off
user aturcuan on >GANTI_DENGAN_PASSWORD_ACAK ~aturcuan:* +@read +@write +@connection -@dangerous
```

Pastikan owner/group file ACL mengikuti user service yang terlihat pada unit
systemd, lalu restart dan aktifkan servicenya. Contoh nama unit yang umum:

```bash
sudo systemctl restart valkey-server
sudo systemctl enable valkey-server
sudo systemctl status valkey-server --no-pager
```

Jangan membuka port `6379` di firewall Hostinger/UFW. Aplikasi dan Valkey berada
di mesin yang sama dan berkomunikasi melalui `127.0.0.1`.

## Mengaktifkan aplikasi

Tambahkan ke `.env` production:

```dotenv
CACHE_ENABLED=true
REDIS_URL=redis://aturcuan:PASSWORD_ACL@127.0.0.1:6379
CACHE_PREFIX=aturcuan
CACHE_TTL_SECONDS=30
CACHE_CONNECT_TIMEOUT_MS=500
CACHE_OPERATION_TIMEOUT_MS=250
CACHE_DEBUG=false
```

Jika password berisi karakter khusus URL, encode karakter tersebut terlebih
dahulu. Jangan commit `.env`.

Uji sebelum restart aplikasi:

```bash
npm run cache:check
```

Script deploy juga menjalankan pemeriksaan ini otomatis ketika
`CACHE_ENABLED=true`.

## Rollout dan pemantauan

1. Deploy pertama dengan `CACHE_ENABLED=false`; pastikan build dan aplikasi sehat.
2. Instal dan amankan Valkey, lalu jalankan `npm run cache:check`.
3. Ubah ke `CACHE_ENABLED=true` dan deploy ulang.
4. Pantau `pm2 logs aturcuan` untuk event `cache_error`. Aktifkan
   `CACHE_DEBUG=true` hanya sementara jika perlu melihat hit/miss.
5. Pantau Valkey dengan `valkey-cli --user aturcuan --askpass INFO memory` dan
   `INFO stats`. Jangan menaruh password langsung di command history.

Rollback cukup mengubah `CACHE_ENABLED=false` lalu restart aplikasi. Tidak ada
data bisnis yang hilang karena Valkey hanya menyimpan hasil turunan.

Rujukan resmi: [instalasi Valkey](https://valkey.io/topics/installation/),
[keamanan](https://valkey.io/topics/security/),
[ACL](https://valkey.io/topics/acl/), dan
[persistence](https://valkey.io/docs/topics/persistence/).
