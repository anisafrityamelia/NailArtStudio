<?php

use App\Models\Layanan;
use App\Models\PengaturanBooking;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

$runDir = getenv('E2E_RUN_DIR');
if (! $runDir || getenv('APP_ENV') !== 'testing') {
    throw new RuntimeException('Jalankan melalui npm run test:e2e.');
}
$database = $runDir.'/database.sqlite';
if (! is_dir($runDir) || file_exists($database)) {
    throw new RuntimeException('E2E memerlukan direktori baru dan tidak menimpa database.');
}
// Bootstrap memeriksa path sebelum membuka koneksi database.
$app = require __DIR__.'/bootstrap.php';
touch($database);
foreach (glob(database_path('migrations/*.php')) as $file) {
    $name = basename($file);
    // Dua ALTER ENUM hanya didukung MySQL. SQLite memakai string status tanpa enum.
    if (str_contains($name, 'update_status_enum_on_pesanan')) {
        continue;
    }
    (require $file)->up();
    if (str_contains($name, 'create_pesanan_table')) {
        Schema::table('pesanan', function (Blueprint $table) {
            $table->string('status')->default('menunggu_pembayaran')->change();
        });
    }
}
User::create(['nama_pengguna' => 'Admin E2E', 'email' => 'admin@e2e.test', 'password' => 'E2e-Test-2026!', 'role' => 'admin']);
User::create(['nama_pengguna' => 'Pelanggan E2E', 'email' => 'pelanggan@e2e.test', 'password' => 'E2e-Test-2026!', 'role' => 'pelanggan']);
foreach (['nail_art' => 'Nail Art', 'presson' => 'Press On', 'eyelash' => 'Eyelash', 'remove' => 'Remove', 'behel' => 'Behel', 'waxing' => 'Waxing', 'diamond_gigi' => 'Diamond Gigi', 'catok' => 'Catok'] as $category => $name) {
    Layanan::create(['nama_layanan' => $name, 'kategori_layanan' => $category, 'harga_dasar' => 100000,
        'durasi_menit' => 60, 'status_layanan' => 'aktif', 'deskripsi_layanan' => 'Layanan untuk pengujian browser otomatis.']);
}
PengaturanBooking::create(['jam_buka' => '09:00', 'jam_tutup' => '18:00', 'durasi_slot' => 30, 'jumlah_karyawan' => 1]);
echo "Database E2E baru siap. WhatsApp dinonaktifkan.\n";
