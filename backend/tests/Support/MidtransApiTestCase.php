<?php

namespace Tests\Support;

use App\Models\PengaturanBooking;
use App\Models\Pesanan;
use App\Models\TransaksiMidtrans;
use App\Models\User;
use App\Services\MidtransService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

abstract class MidtransApiTestCase extends TestCase
{
    protected User $customer;

    protected Pesanan $order;

    protected $gateway;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'midtrans_api_test',
            'database.connections.midtrans_api_test' => [
                'driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => true,
            ],
            'midtrans.is_production' => false,
            'midtrans.signature_secret_key' => 'webhook-test-secret',
            'midtrans.merchant_id' => 'TEST-MERCHANT',
            'midtrans.dp_amount' => 50000,
            'midtrans.snap_expiry_minutes' => 10,
        ]);
        Http::preventStrayRequests();
        (require database_path('migrations/0001_01_01_000000_create_users_table.php'))->up();
        (require database_path('migrations/2026_04_30_134151_create_layanans_table.php'))->up();
        // Skema pesanan final untuk tes API; migration enum lama memakai SQL khusus MySQL.
        Schema::create('pesanan', function (Blueprint $table) {
            $table->id('id_pesanan');
            $table->string('kode_pesanan')->unique();
            $table->unsignedBigInteger('id_pengguna');
            $table->unsignedBigInteger('id_layanan');
            $table->string('status');
            $table->date('tanggal_pesanan')->nullable();
            $table->time('jam_pesanan')->nullable();
            $table->integer('harga_final')->nullable();
            $table->text('catatan_admin')->nullable();
            $table->dateTime('tanggal_konfirmasi')->nullable();
            $table->unsignedBigInteger('dikonfirmasi_oleh')->nullable();
            $table->timestamps();
        });
        (require database_path('migrations/2026_05_17_013858_create_pembayaran_table.php'))->up();
        (require database_path('migrations/2026_12_20_070000_add_midtrans_payment_storage.php'))->up();
        (require database_path('migrations/2026_12_20_080000_create_notifikasi_dp_table.php'))->up();
        (require database_path('migrations/2026_05_21_104739_create_pengaturan_booking_table.php'))->up();
        (require database_path('migrations/2026_05_21_135805_create_jadwal_khusus_table.php'))->up();
        (require database_path('migrations/2026_05_21_205046_create_kapasitas_khusus_table.php'))->up();
        PengaturanBooking::create(['jam_buka' => '09:00', 'jam_tutup' => '18:00', 'durasi_slot' => 30, 'jumlah_karyawan' => 1]);
        (require database_path('migrations/2026_05_24_121324_create_ulasan_table.php'))->up();
        foreach (glob(database_path('migrations/*create_detail_*.php')) as $migration) {
            (require $migration)->up();
        }
        $this->customer = User::create([
            'nama_pengguna' => 'Pelanggan Tes', 'email' => 'customer@example.test',
            'password' => 'test-password', 'role' => 'pelanggan',
        ]);
        $serviceId = DB::table('layanan')->insertGetId([
            'nama_layanan' => 'Nail Art', 'kategori_layanan' => 'nail_art',
            'harga_dasar' => 100000, 'durasi_menit' => 60,
        ], 'id_layanan');
        $this->order = Pesanan::create([
            'kode_pesanan' => 'ORD-API-1', 'id_pengguna' => $this->customer->id_pengguna,
            'id_layanan' => $serviceId, 'status' => 'menunggu_pembayaran',
            'tanggal_pesanan' => now()->addDays(2)->toDateString(), 'jam_pesanan' => '10:00',
            'harga_final' => 175000,
        ]);
        $this->gateway = Mockery::mock(MidtransService::class);
        $this->app->instance(MidtransService::class, $this->gateway);
    }

    protected function tearDown(): void
    {
        DB::purge('midtrans_api_test');
        parent::tearDown();
    }

    protected function start(): TransaksiMidtrans
    {
        Sanctum::actingAs($this->customer);
        $this->expectCheckout();
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])->assertOk();

        return TransaksiMidtrans::firstOrFail();
    }

    protected function expectCheckout(): void
    {
        $this->gateway->shouldReceive('createDpTransaction')->once()->withArgs(function ($id, $customer) {
            return str_starts_with($id, 'DP-') && $customer['email'] === $this->customer->email;
        })->andReturn((object) ['token' => 'snap-test-token', 'redirect_url' => 'https://example.test/checkout']);
    }

    protected function remote(TransaksiMidtrans $attempt, string $status): object
    {
        return (object) [
            'order_id' => $attempt->midtrans_order_id, 'gross_amount' => '50000.00',
            'currency' => 'IDR', 'transaction_id' => 'gateway-'.$attempt->id_transaksi_midtrans,
            'status_code' => '200',
            'transaction_status' => $status, 'payment_type' => 'bank_transfer', 'fraud_status' => 'accept',
        ];
    }

    protected function statusUrl(): string
    {
        return '/api/pelanggan/pembayaran/'.$this->order->id_pesanan.'/status';
    }

    protected function retryUrl(): string
    {
        return '/api/pelanggan/pembayaran/'.$this->order->id_pesanan.'/retry';
    }
}
