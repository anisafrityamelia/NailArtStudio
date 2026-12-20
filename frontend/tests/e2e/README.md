# Pengujian fungsional dengan browser otomatis

Suite ini menjalankan production build UI Next.js, Laravel, autentikasi Sanctum, penyimpanan file,
dan database SQLite baru. Respons API aplikasi tidak dipalsukan. Pembayaran pada
skenario utama memakai Snap asli dan simulator BCA Midtrans Sandbox.

## Menjalankan

Dari folder `frontend`:

```powershell
npm run test:e2e:headed
```

Browser Edge terlihat dan mengerjakan langkah pengujian. Untuk menjalankan tanpa
jendela browser, gunakan `npm run test:e2e`. Untuk memilih skenario secara
interaktif, gunakan `npm run test:e2e:ui`.
Pada mode UI, tutup dan jalankan kembali proses sebelum mengulang skenario yang
membuat data agar memakai dataset baru. Suite sengaja tidak menghapus data di
tengah proses, sehingga database tetap tersedia untuk pemeriksaan hasil.

Prasyarat:

- PHP, dependency Composer dan npm sudah tersedia.
- Key Sandbox backend di `backend/.env`, Client Key Sandbox di `frontend/.env.local`.
- Koneksi internet untuk font saat build, Snap, dan simulator Midtrans.
- Port 3100 dan 8010 kosong; server aplikasi biasa di 3000/8000 boleh tetap aktif.
- Perekam video Playwright tersedia (`npx playwright install ffmpeg`).
- Windows memakai Edge yang terpasang. Platform lain perlu `npx playwright install chromium`.

Kecepatan gerakan bisa disesuaikan dengan `E2E_SLOW_MO` dalam milidetik:

```powershell
$env:E2E_SLOW_MO = '300'
npm run test:e2e:headed
```

Contoh menjalankan satu skenario:

```powershell
npm run test:e2e:headed -- --grep "pelanggan booking Nail Art"
```

## Data dan isolasi

Setiap proses membuat direktori `backend/storage/framework/testing/browser-e2e-*`
berisi database, unggahan, dan log sendiri. Tidak ada `migrate:fresh`, penyalinan,
atau penghapusan database utama. Direktori lama disimpan untuk pemeriksaan.
Frontend memakai `.next-e2e`, sehingga cache server pengembangan biasa terpisah.
Server dimulai dan dihentikan otomatis oleh Playwright; server yang sudah memakai
port pengujian tidak digunakan kembali. URL server asli port 8000 diblokir dalam
browser pengujian untuk mencegah akses tanpa sengaja.

Fixture memakai migration aplikasi dengan dua pengecualian ALTER ENUM khusus
MySQL. Kolom status SQLite menjadi string; ini bukan pengujian migrasi MySQL.
Semua controller, service, aturan kapasitas, model, dan API adalah kode aplikasi
yang sama. File bootstrap/router pengujian tidak didaftarkan di route aplikasi.

Akun berikut hanya dibuat pada database E2E:

| Role | Email | Kata sandi |
| --- | --- | --- |
| Admin | admin@e2e.test | E2e-Test-2026! |
| Pelanggan | pelanggan@e2e.test | E2e-Test-2026! |

Delapan layanan disediakan agar suite tidak bergantung pada isi database pribadi.
Tanggal booking dihitung dari tanggal saat tes berjalan.

## Cakupan

| Area | Skenario |
| --- | --- |
| Akun | Registrasi, konfirmasi sandi berbeda, login salah/benar, edit profil/foto, ubah sandi, login sandi baru, logout |
| Hak akses | Pengunjung wajib login, pelanggan tidak bisa memakai API admin, role berbeda ditolak dari halaman |
| Booking | Nail Art, Press On, Eyelash, Remove, Behel, Waxing, Diamond Gigi, Catok; slot yang ditahan tidak dapat dipilih ulang |
| DP | Snap asli, pilihan BCA VA, simulator Sandbox pada Nail Art dan Press On, konfirmasi lewat GET Status aplikasi |
| Pesanan | Admin melihat pesanan belum dibayar dengan edit dinonaktifkan; harga final, diproses, siap diambil (Press On), selesai; pelanggan melihat sisa dan riwayat |
| Ulasan | Tambah/edit/hapus ulasan pelanggan; admin menyembunyikan/menampilkan ulasan |
| Pengguna | Tambah, edit, reset sandi, hapus akun oleh admin |
| Jadwal | Edit default, jam tutup tidak valid, tambah/edit/hapus jadwal khusus dan kapasitas khusus |
| Layanan/beranda | Edit layanan, tambah/edit/hapus kategori harga dengan unggahan gambar, edit deskripsi beranda |
| Laporan | Data pesanan selesai, perhitungan sisa, enam card, ekspor PDF |

WhatsApp dinonaktifkan di konfigurasi server E2E. Tidak ada pesan asli yang dikirim.
Suite ini belum mengotomatisasi seluruh kombinasi input atau semua metode bayar.
Pengujian webhook HTTPS, notifikasi ganda, kegagalan gateway, dan expiry juga
tersedia pada tes Laravel serta suite `npm run test:payments`. Suite E2E ini
mengonfirmasi pembayaran melalui polling GET Status, bukan tunnel webhook publik.

## Hasil

```powershell
npm run test:e2e:report
```

Laporan HTML berada di `e2e-report/index.html`, hasil JSON dan video ada di
`e2e-results`. Kegagalan menyertakan screenshot, snapshot halaman dan trace.
Laporan, video, database dan file sesi tidak dimasukkan Git.
Transaksi Sandbox tetap bisa terlihat pada dashboard merchant setelah tes berakhir.

Referensi resmi:
[mode browser terlihat](https://playwright.dev/docs/running-tests),
[video Playwright](https://playwright.dev/docs/videos),
[simulator Sandbox Midtrans](https://docs.midtrans.com/docs/testing-payment-on-sandbox).
