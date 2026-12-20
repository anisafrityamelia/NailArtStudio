<?php

namespace Tests\Feature;

use App\Models\Pembayaran;
use App\Models\TransaksiMidtrans;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\QueryException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class MidtransPaymentStorageTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // Tes ini hanya menjalankan migration pembayaran pada SQLite dalam memori.
        config([
            'database.default' => 'midtrans_storage_test',
            'database.connections.midtrans_storage_test' => [
                'driver' => 'sqlite',
                'database' => ':memory:',
                'foreign_key_constraints' => true,
            ],
        ]);

        Schema::create('pesanan', function (Blueprint $table) {
            $table->id('id_pesanan');
        });
        DB::table('pesanan')->insert(['id_pesanan' => 1]);
        (require database_path('migrations/2026_05_17_013858_create_pembayaran_table.php'))->up();

        Pembayaran::create([
            'id_pesanan' => 1,
            'kode_pembayaran' => 'DP-LEGACY',
            'nominal_pembayaran' => 50000,
            'bukti_pembayaran' => 'bukti-pembayaran/legacy.png',
            'status_verifikasi' => 'terverifikasi',
            'tanggal_pembayaran' => '2026-12-19 10:00:00',
        ]);

        $this->migration()->up();
    }

    protected function tearDown(): void
    {
        DB::purge('midtrans_storage_test');
        parent::tearDown();
    }

    public function test_legacy_payment_and_nullable_transfer_proof_are_preserved(): void
    {
        $payment = Pembayaran::firstOrFail();
        $this->assertSame('manual', $payment->payment_provider);
        $this->assertSame('bukti-pembayaran/legacy.png', $payment->bukti_pembayaran);
        $this->assertSame('terverifikasi', $payment->status_verifikasi);
        $this->assertSame(50000, $payment->nominal_pembayaran);
        $this->assertSame('2026-12-19 10:00:00', $payment->tanggal_pembayaran);
        $this->assertSame(1, Pembayaran::count());

        $new = Pembayaran::create([
            'id_pesanan' => 1,
            'kode_pembayaran' => 'DP-MIDTRANS',
            'nominal_pembayaran' => 50000,
            'payment_provider' => 'midtrans',
        ])->fresh();
        $this->assertNull($new->bukti_pembayaran);
        $this->assertNull($new->url_bukti_pembayaran);
    }

    public function test_payment_can_keep_multiple_attempts_and_midtrans_status_is_initially_null(): void
    {
        $payment = Pembayaran::firstOrFail();
        $payment->transaksiMidtrans()->create($this->attempt('DP-ATTEMPT-1') + [
            'transaction_status' => 'expire',
            'snap_token' => 'private-token',
            'redirect_url' => 'https://example.test/checkout',
        ]);
        $latest = $payment->transaksiMidtrans()->create($this->attempt('DP-ATTEMPT-2'));

        $this->assertSame(2, $payment->transaksiMidtrans()->count());
        $this->assertSame($payment->id_pembayaran, $latest->pembayaran->id_pembayaran);
        $this->assertNull($latest->fresh()->transaction_status);
        $this->assertFalse($latest->fresh()->is_production);
        $this->assertSame(50000, $latest->fresh()->gross_amount);
        $this->assertArrayNotHasKey('snap_token', $payment->transaksiMidtrans()->first()->toArray());
        $this->assertArrayNotHasKey('redirect_url', $payment->transaksiMidtrans()->first()->toArray());

        $latest->update(['paid_at' => '2026-12-20 13:00:00', 'transaction_status' => 'settlement']);
        $this->assertSame('2026-12-20 13:00:00', $latest->fresh()->paid_at->format('Y-m-d H:i:s'));
    }

    public function test_duplicate_midtrans_order_id_is_rejected(): void
    {
        $payment = Pembayaran::firstOrFail();
        $payment->transaksiMidtrans()->create($this->attempt('DP-DUPLICATE'));
        $this->expectException(QueryException::class);
        $payment->transaksiMidtrans()->create($this->attempt('DP-DUPLICATE'));
    }

    public function test_duplicate_transaction_id_is_rejected(): void
    {
        $payment = Pembayaran::firstOrFail();
        $payment->transaksiMidtrans()->create($this->attempt('DP-1') + ['transaction_id' => 'gateway-id']);
        $this->expectException(QueryException::class);
        $payment->transaksiMidtrans()->create($this->attempt('DP-2') + ['transaction_id' => 'gateway-id']);
    }

    public function test_attempt_cannot_reference_a_missing_payment(): void
    {
        $this->expectException(QueryException::class);
        TransaksiMidtrans::create($this->attempt('DP-MISSING') + ['id_pembayaran' => 999]);
    }

    public function test_rollback_preserves_legacy_payment(): void
    {
        $this->migration()->down();
        $this->assertFalse(Schema::hasTable('transaksi_midtrans'));
        $this->assertFalse(Schema::hasColumn('pembayaran', 'payment_provider'));
        $this->assertSame('DP-LEGACY', Pembayaran::firstOrFail()->kode_pembayaran);

        $this->migration()->up();
        $this->assertTrue(Schema::hasTable('transaksi_midtrans'));
    }

    private function attempt(string $orderId): array
    {
        return ['midtrans_order_id' => $orderId, 'gross_amount' => 50000];
    }

    private function migration(): Migration
    {
        return require database_path('migrations/2026_12_20_070000_add_midtrans_payment_storage.php');
    }
}
