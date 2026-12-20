# Konfigurasi Midtrans Sandbox

Integrasi ini menggunakan Midtrans Snap untuk DP Rp50.000 pada semua layanan.
Pelunasan dilakukan di studio. Harga final tetap ditentukan admin untuk laporan.

## Konfigurasi lokal

Isi variabel berikut di `.env` backend menggunakan kredensial Sandbox milik akun sendiri.

```dotenv
MIDTRANS_MERCHANT_ID=
MIDTRANS_CLIENT_KEY=
MIDTRANS_SERVER_KEY=
MIDTRANS_SIGNATURE_SECRET_KEY=
MIDTRANS_IS_PRODUCTION=false
```

Server Key berasal dari key aktif yang diberi izin Snap Checkout Write dan Core API Read.
Signature Secret Key adalah nilai terpisah pada dashboard. Penggunaannya akan
dipakai untuk memeriksa tanda tangan webhook sebelum memeriksa GET Status.

Jangan memasukkan kredensial ke `.env.example` atau Git. Setelah mengubah `.env`, jalankan
`php artisan config:clear`.

## Cakupan tahap konfigurasi

`App\Services\MidtransService` menyediakan pembuatan transaksi DP dan pemeriksaan
status transaksi melalui SDK resmi. Nominal berasal dari konfigurasi backend.
Order ID yang dikirim ke service harus dibuat backend dan unik untuk setiap
percobaan pembayaran. Pengecekan kepemilikan pesanan dan penyimpanan transaksi
akan ditambahkan pada tahap API pembayaran.

Service sekarang tersedia melalui API pelanggan yang memeriksa pemilik pesanan.
Halaman pembayaran frontend menggunakan Snap Popup untuk pembayaran baru.
Pengujian otomatis menggunakan respons simulasi tanpa membuat transaksi Midtrans.

Jalankan pengujian dengan `php artisan test --filter=MidtransServiceTest`.

Dokumentasi SDK tersedia di https://github.com/Midtrans/midtrans-php.

## Penyimpanan pembayaran

Migration `2026_12_20_070000_add_midtrans_payment_storage.php` menambahkan
`payment_provider` pada `pembayaran`. Nilai bawaan `manual` mempertahankan
identitas pembayaran lama. Controller pembayaran Midtrans nantinya mengisi
nilai `midtrans`.

Relasi `Pembayaran::transaksiMidtrans()` menyimpan semua percobaan pembayaran
pada tabel `transaksi_midtrans`. Setiap percobaan memiliki Midtrans Order ID unik,
nominal, environment, token Snap, metode, status, dan waktu transaksi sendiri.
Transaksi kedaluwarsa tetap disimpan ketika percobaan baru dibuat.
`transaction_status` bernilai null sebelum Midtrans menetapkan status pembayaran.
Token dan URL checkout disembunyikan dari serialisasi model umum.

`snap_expires_at` menyimpan masa berlaku halaman Snap, sedangkan `expires_at`
menyimpan masa berlaku pembayaran yang dipilih. Nilai diisi dari integrasi API
pada tahap berikutnya, sesuai respons dan konfigurasi Midtrans.

Kolom bukti transfer sudah nullable pada migration lama. Kolom lama beserta
`status_verifikasi` tetap tersedia agar controller, riwayat, dan laporan yang
ada tetap berjalan. Tahap API dan webhook akan menyelaraskan ringkasan DP
dengan hasil verifikasi Midtrans. Harga final pesanan tetap terpisah.

Untuk menjalankan migration ini saja, gunakan
`php artisan migrate --path=database/migrations/2026_12_20_070000_add_midtrans_payment_storage.php`.
Rollback migration ini menghapus tabel percobaan Midtrans beserta isinya,
namun mempertahankan pembayaran lama. Hindari rollback setelah ada transaksi
Midtrans yang perlu disimpan.

Tes penyimpanan dapat dijalankan dengan
`php artisan test --filter=MidtransPaymentStorageTest`.

## API pembayaran pelanggan

Ketiga endpoint membutuhkan Bearer token Sanctum dengan role `pelanggan`.
Parameter `{id}` adalah **ID pesanan**, bukan ID pembayaran atau Midtrans Order ID.

| Method | Endpoint | Tujuan |
| --- | --- | --- |
| POST | `/api/pelanggan/pembayaran/snap` | Buat atau gunakan kembali checkout |
| GET | `/api/pelanggan/pembayaran/{id}/status` | Periksa status langsung ke Midtrans |
| POST | `/api/pelanggan/pembayaran/{id}/retry` | Periksa transaksi lama lalu buat percobaan baru jika sudah berakhir |

Body endpoint Snap cukup `{"id_pesanan": 123}`. Nominal dan identitas pelanggan
ditentukan backend. Ketiga endpoint mengembalikan objek `data` yang mencakup
`midtrans_order_id`, `nominal_dp`, `is_paid`, `transaction_status`, `payment_type`,
`status_pesanan`, `can_retry`, masa berlaku, serta token dan URL checkout jika
masih dapat digunakan. Respons memakai Cache-Control no-store.

Checkout yang berulang mengembalikan percobaan yang sama. Permintaan retry
memeriksa status Midtrans terlebih dahulu. Status pending dipertahankan karena
kode pembayaran masih dapat dibayar. Percobaan baru hanya dibuat untuk deny,
expire, cancel, atau failure. Tidak ada percobaan baru ketika GET Status gagal.
Untuk Snap yang belum dipakai, respons Midtrans 404 dianggap belum memilih
metode pembayaran. Snap itu bisa diganti setelah masa berlaku halamannya habis.
Masa berlaku checkout baru adalah 10 menit, mengikuti konfigurasi backend
`snap_expiry_minutes`; kebijakan penahanan slot akan ditangani pada tahap jadwal.
Durasi `page_expiry` dikirim eksplisit agar masa berlaku halaman Snap selaras
dengan `snap_expires_at`. Durasi pembayaran per metode juga dikirim melalui
`expiry`; waktu akhirnya tetap mengikuti hasil GET Status dari Midtrans.
Start time pembayaran dikirim dalam zona Asia/Jakarta agar hitungan 10 menit
dimulai saat checkout dibuat, termasuk waktu memilih metode pembayaran.
Transaksi yang sudah diterbitkan sebelum pengaturan ini diubah tetap memakai
masa berlaku sebelumnya. Token aktif lama tidak diganti atau dibatalkan otomatis.

Pesanan dikunci dengan lockForUpdate selama permintaan pembayaran diproses.
Transaksi database meliputi pembuatan checkout, dengan timeout HTTP 25 detik.
Jika Midtrans berhasil membuat token tetapi penulisan database gagal, token
tidak diteruskan ke pelanggan. Token remote tersebut akan berakhir sendiri.

Sinkronisasi memeriksa Order ID, nominal, mata uang, ID transaksi dan status
sebelum menandai DP terverifikasi. Capture memerlukan fraud_status accept.
Settlement memerlukan fraud_status accept atau tidak ada nilai fraud_status.
DP berhasil otomatis membuat layanan bertanggal menjadi terjadwal dan pesanan
tanpa tanggal (Press On) menjadi diproses. Harga final tidak diubah. Verifikasi
DP otomatis tidak menunggu input harga final admin.

Reversal/refund yang terkonfirmasi dicatat dengan status_verifikasi ditolak.
Harga final dan status pengerjaan dipertahankan untuk penanganan admin.
Notifikasi WhatsApp DP masuk ke antrean persisten. Webhook tersedia agar sinkronisasi
juga berjalan ketika pelanggan menutup browser.

HTTP 401 berarti belum login, 403 berarti role tidak sesuai, 404 berarti
pesanan bukan milik pengguna atau pembayaran belum ada, 409 berarti pembayaran
tidak dapat dilanjutkan, 422 berarti input tidak valid, dan 502 berarti layanan
Midtrans gagal diperiksa atau memberikan data yang tidak sesuai.

Endpoint upload manual lama sekarang mengembalikan HTTP 410 dan petunjuk memakai
Midtrans. Tidak ada pembayaran manual baru yang dibuat. Bukti dan status manual
lama tetap tersimpan. Input harga final admin tidak dapat memverifikasi transaksi
Midtrans secara manual.

## Frontend Snap Popup

Frontend membaca `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` dan
`NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION` dari `frontend/.env.local`.
Environment harus sama dengan backend. File contoh tersedia di
`frontend/.env.example`. Server Key dan Signature Secret Key hanya disimpan
di backend. Restart server Next.js setelah mengubah konfigurasi publik jika
perubahan belum terbaca; production memerlukan build ulang.

Halaman `/page/pemesanan/pembayaran?id={id_pesanan}` memuat Snap.js melalui
Next Script. Tombol Bayar Sekarang memanggil endpoint Snap, tombol Lanjutkan
Pembayaran memakai checkout aktif, dan Coba Bayar Lagi memakai endpoint retry.
Callback Snap memicu GET Status ke backend. Halaman konfirmasi memeriksa lagi
status melalui backend sebelum menampilkan DP berhasil.

Status diperiksa otomatis setiap 10 detik selama checkout masih aktif dan tab
terlihat. Tombol Cek Status Pembayaran tersedia untuk pemeriksaan manual.
Polling frontend menjadi pemeriksaan tambahan selain webhook.
Pesanan dengan pembayaran manual lama diarahkan untuk melihat riwayatnya.

Tes browser pembayaran dan pesanan tersedia melalui `npm run test:payments` pada folder frontend.
Tes memakai Edge headless di Windows dan Chromium di platform lain.
Di platform selain Windows, siapkan browser dengan `npx playwright install chromium`.
Playwright menggunakan server localhost:3000 yang sudah aktif atau menyalakan
server pengembangan sendiri. Tes menyimulasikan API dan Snap.js sehingga tidak
memerlukan akun pelanggan, pembayaran, atau database asli.

Pemeriksaan popup asli pada 20 Desember 2026 berhasil menampilkan merchant dan
DP Rp50.000 menggunakan checkout Sandbox dari database sementara. Setelah
pengaturan durasi menjadi 10 menit, start_time Asia/Jakarta, dan bahasa Indonesia,
popup menampilkan hitung mundur normal sekitar 00:09:44. Respons API juga
mengonfirmasi expiry.duration 10 menit. Tidak ada metode pembayaran yang dipilih
pada pemeriksaan tersebut. Validasi kedaluwarsa aplikasi tetap menggunakan data
transaksi backend.

## Tema popup di dashboard Midtrans

Warna dan logo di dalam iframe Snap diatur melalui akun merchant Sandbox pada
Settings > Snap Checkout > Theme and Logo. CSS aplikasi tidak mengatur isi popup.
Pengaturan yang disarankan sesuai tema UI aplikasi adalah warna utama #7D344B,
aksen pink #E6B1C2 jika tersedia, input serta tombol Rounded, dan font sans-serif.
Gunakan logo putih `frontend/public/logo full 1 nailart (putih).png` pada header
burgundy. Logo berukuran sekitar 54 KB, di bawah batas unggahan 200 KB.
Simpan pengaturan melalui Save pada dashboard agar tema merchant diterapkan.
Bahasa popup disetel ke Indonesia melalui opsi Snap language di frontend.

Panduan resmi tersedia di
https://docs.midtrans.com/docs/snap-preference-snap-checkout-settings.

Jalankan `php artisan test --filter=PembayaranMidtransApiTest` untuk tes akses,
nominal, pengulangan request, retry, perubahan status, dan kegagalan gateway.

## Webhook Midtrans

Endpoint publik adalah `POST /api/midtrans/notification` dengan body JSON.
Tidak ada autentikasi pelanggan atau CSRF di endpoint API ini. Backend memeriksa
`signature_key` memakai `MIDTRANS_SIGNATURE_SECRET_KEY` sesuai rumus resmi
SHA512(order_id + status_code + gross_amount + SignatureSecretKey), kemudian
mengambil status terbaru langsung dari Midtrans menggunakan Server Key.
Nilai status dari body notifikasi tidak menentukan pembayaran lunas.

Signature yang tidak valid mendapat HTTP 401, format tidak valid HTTP 422,
dan kegagalan verifikasi API mendapat HTTP 503 agar Midtrans mencoba kembali.
Notifikasi sah untuk contoh order yang tidak tersimpan mendapat HTTP 200.
Respons webhook tidak memuat token checkout atau data pelanggan. Log hanya
mencatat Order ID dan hasil pemrosesan, tanpa key atau body notifikasi lengkap.

Seluruh perubahan dikunci melalui pesanan dan diproses dalam transaksi database.
Webhook memperbarui percobaan yang sesuai dengan Midtrans Order ID, termasuk
percobaan lama. Ringkasan DP tetap terverifikasi jika salah satu percobaan masih
berstatus sukses. Notifikasi pending terlambat tidak menurunkan status sukses,
dan pembayaran ulang tidak menghapus riwayat percobaan sebelumnya.
Keberhasilan diperiksa dari status_code 200, settlement/capture, fraud status,
Order ID, ID transaksi, nominal, mata uang, serta Merchant ID jika tersedia.
GET Status memiliki timeout 10 detik. Harga final tetap ditentukan admin.

## Menjalankan webhook lokal di Windows

Cloudflare Tunnel memakai relay lokal pada port 8001. Relay hanya menerima path
webhook dengan metode POST dan menonaktifkan tampilan debug. Path lain mendapat
HTTP 404, termasuk route admin dan file .env. Server utama localhost:8000 tetap
digunakan frontend. Binary cloudflared ada di backend/.tools dan tidak masuk Git.
Binary resmi dapat diperoleh dari
https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/.

Jalankan perintah dari folder backend melalui PowerShell.

```powershell
.\tools\midtrans-webhook.ps1 -Action start
.\tools\midtrans-webhook.ps1 -Action status
.\tools\midtrans-webhook.ps1 -Action stop
```

Start menjalankan relay dan tunnel sebagai proses tersembunyi, menyimpan URL
HTTPS pada MIDTRANS_NOTIFICATION_URL di .env, dan membersihkan cache konfigurasi.
Status menampilkan URL dan proses yang masih hidup. Stop menghentikan proses
yang dibuat skrip serta mengosongkan URL aktif yang dikelolanya.

Checkout baru mengirim URL tersebut melalui X-Override-Notification pada SDK
Midtrans. Pengaturan ini mengarahkan notifikasi per transaksi ke relay lokal.
URL juga dapat disimpan pada Payment Notification URL di dashboard Sandbox
jika dibutuhkan. URL berubah ketika tunnel dibuat ulang. Transaksi yang sudah
terbit dengan URL sesi sebelumnya tetap dapat disinkronkan melalui Cek Status
Pembayaran. Tunnel dan koneksi internet perlu tetap aktif untuk menerima webhook.

## Pengujian webhook

Jalankan `php artisan test --filter=MidtransNotificationTest` untuk menguji
notifikasi sah, tanda tangan salah, payload berubah, duplikasi, urutan terlambat,
kegagalan API, expiry, Press On, dan beberapa percobaan pembayaran.

Uji integrasi Sandbox pada 20 Desember 2026 memakai SQLite terpisah dan BCA VA.
Browser checkout ditutup sebelum pembayaran diselesaikan di simulator resmi.
Notifikasi pending dan settlement diterima melalui HTTPS publik, lalu DP menjadi
terverifikasi dan pesanan terjadwal tanpa polling aplikasi atau tindakan admin.
Data pesanan asli tidak dipakai oleh pengujian ini. Tidak ada uang sungguhan
atau WhatsApp yang dikirim. Artefak uji berada pada storage/framework/testing
dan tidak masuk Git.

Dokumentasi notifikasi resmi tersedia di
https://docs.midtrans.com/docs/https-notification-webhooks.

## Fitur pelanggan dan admin

API daftar pesanan pelanggan, pesanan aktif admin, riwayat admin, dan detail
pesanan menyertakan ringkasan_pembayaran. Ringkasan menampilkan penyedia, metode,
status DP, nominal DP, DP terverifikasi yang diterima, harga final, sisa bayar,
ID transaksi Midtrans, dan waktu pembayaran. Token Snap tetap disembunyikan.
Relasi percobaan pembayaran dimuat sekaligus untuk daftar pesanan.

Sisa pembayaran dihitung dari harga final dikurangi DP terverifikasi. Harga
final yang belum diisi menghasilkan nilai null dan teks menunggu harga final.
Harga final nol tetap dibedakan dari harga final yang belum ada. Jika DP
melebihi harga final, sisa bayar menjadi nol dan selisih ditampilkan untuk
dikonfirmasikan dengan admin studio. Sistem tidak melakukan refund otomatis.

Contoh harga final Rp175.000 dan DP terverifikasi Rp50.000 menghasilkan sisa
pelunasan di studio Rp125.000. DP sudah termasuk harga final sehingga tidak
ditambahkan lagi. Sistem ini belum mencatat transaksi pelunasan di studio.
Pada pesanan selesai, label menampilkan bagian pelunasan di studio sebagai
perhitungan, tanpa mengklaim bahwa Midtrans menerima pelunasan tersebut.

Pelanggan dapat melihat status utama pada tabel pesanan dan ringkasan DP pada modal
detail. Pembayaran Midtrans tidak menampilkan bukti transfer. Riwayat manual
tetap menampilkan bukti yang sudah tersimpan. Halaman konfirmasi pembayaran
memakai pemeriksaan backend yang sama dengan alur Snap.

Admin dapat melihat pesanan yang masih menunggu pembayaran, tetapi harga final
dan pengerjaan Midtrans hanya dapat dikelola setelah DP terverifikasi. Harga
final atau catatan dapat disimpan tanpa mengganti status pengerjaan. Form tidak
ditutup ketika API menolak penyimpanan sehingga input tetap dapat diperbaiki.
Harga final berupa Rupiah bulat nonnegatif dan wajib ada sebelum pesanan selesai.
Perubahan melalui endpoint pesanan aktif tidak membuka kembali pesanan riwayat.

Verifikasi manual hanya dipertahankan untuk pembayaran manual lama yang masih
perlu ditinjau. Pembayaran Midtrans selalu memakai verifikasi gateway. Perubahan
harga saja tidak mengirim ulang WhatsApp perubahan status. Sinkronisasi notifikasi
dan laporan tersedia pada tahap 8.

Jalankan `php artisan test --filter=RingkasanPembayaranTest` untuk menguji
ringkasan keuangan, perlindungan harga final, serta kompatibilitas riwayat manual.

## Tahap 8 — Jadwal, laporan, dan WhatsApp

Migration `2026_12_20_080000_create_notifikasi_dp_table.php` menambahkan antrean
WhatsApp khusus DP. Jalankan migration ini sebelum menjalankan kode tahap 8.
Setiap pembayaran memiliki satu baris unik sehingga webhook berulang, polling,
dan beberapa percobaan pembayaran tidak menggandakan pesan DP.

Pesanan bertanggal yang belum membuka checkout menahan kapasitas selama 10 menit
dari pembuatan pesanan. Setelah checkout dibuat, slot tetap ditahan selama status
gateway belum pasti (termasuk pending). Slot dilepas setelah GET Status/webhook
memastikan expire, cancel, deny, atau failure. Jam lokal saja tidak membatalkan
VA yang mungkin masih dapat dibayar. Percobaan Snap tanpa metode pembayaran
berakhir setelah batas Snap dan respons GET Status 404. Harga final tidak berubah.

Pembuatan booking semua layanan bertanggal dan checkout/retry memeriksa jam buka,
jadwal khusus, kapasitas khusus, interval slot, durasi layanan dan benturan seluruh
layanan. Penulisan diserialisasi melalui lock baris pengaturan booking. Pembayaran
yang terlambat dan sudah berhasil tetap terverifikasi; jika slot telah diambil
atau studio tutup, pesanan masuk menunggu_konfirmasi untuk penanganan jadwal admin.
Press On tanpa tanggal langsung diproses setelah DP, tanpa memakai kapasitas studio.
Pesanan kedaluwarsa tetap menunggu_pembayaran agar riwayat dan opsi retry tersimpan;
retry tidak dapat menerbitkan checkout baru ketika slot sudah penuh.

Laporan mengikuti tanggal layanan (tanggal pembuatan untuk pesanan tanpa tanggal),
bukan tanggal pencairan Midtrans. Tabel mencakup DP terverifikasi dan pesanan selesai.
DP pesanan dibatalkan tetap masuk total selama status pembayaran terverifikasi.
Harga final mencakup DP; harga final belum ditentukan ditampilkan terpisah dan tidak
dianggap harga nol. Pelunasan studio adalah perhitungan, bukan bukti kas diterima.
Kartu Total Uang Masuk diganti Pelunasan di Studio (Estimasi), dan ekspor PDF
menjelaskan makna tersebut. Sistem belum mencatat penerimaan pelunasan di studio.

Jalankan scheduler dari folder backend selama pengujian atau sidang:

```powershell
php artisan schedule:work
```

Scheduler setiap menit memeriksa transaksi melewati batas Snap menggunakan GET
Status dan mengirim antrean DP. Jika gateway tidak dapat diperiksa, slot tetap
ditahan. Proses ini terpisah dari relay webhook dan server frontend/backend.
Pada server produksi, gunakan `php artisan schedule:run` setiap menit via cron.
Pastikan cache default tersedia untuk penguncian withoutOverlapping.

Perintah satu kali tersedia untuk pemeriksaan atau pengiriman antrean:

```powershell
php artisan midtrans:sync-pending
php artisan midtrans:send-dp-notifications
```

WhatsApp memakai `FONNTE_TOKEN` di `.env`; restart scheduler setelah perubahan
konfigurasi. Tanpa token, baris tetap pending dan tidak ada permintaan keluar.
Pesan berisi kode pesanan, layanan, DP Rp50.000, jadwal/status, dan petunjuk pelunasan.
Tidak ada token checkout atau ID internal gateway dalam pesan pelanggan.
HTTP sukses saja tidak cukup: respons Fonnte harus memiliki `status: true`.

Status antrean pada tabel `notifikasi_dp` adalah pending, sending, sent, failed,
atau skipped. `sent` berarti penyedia menerima permintaan, bukan bukti pesan telah
dibaca/diterima perangkat pelanggan. Kegagalan WhatsApp tidak membatalkan DP.
Baris sending/failed tidak diulang otomatis karena hasil pengiriman dapat ambigu;
periksa log Fonnte sebelum menindaklanjuti agar tidak mengirim pesan ganda. Tidak
ada pengiriman pesan asli selama pengujian otomatis; semua HTTP Fonnte disimulasikan.

Tes operasional tersedia dengan `php artisan test --filter=OperasionalMidtrans`.
