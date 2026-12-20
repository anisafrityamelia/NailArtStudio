<?php

namespace Tests\Feature;

use App\Models\KapasitasKhusus;
use App\Models\Pesanan;
use App\Services\NotifikasiDpService;
use App\Services\PembayaranMidtransService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\Support\MidtransApiTestCase;

class OperasionalMidtransTambahanTest extends MidtransApiTestCase
{
    public function test_special_capacity_allows_second_customer_but_rejects_third(): void
    {
        KapasitasKhusus::create(['tanggal' => $this->order->tanggal_pesanan, 'jumlah_karyawan' => 2]);
        Pesanan::create([
            'kode_pesanan' => 'ORD-SECOND', 'id_pengguna' => $this->customer->getKey(),
            'id_layanan' => $this->order->id_layanan, 'tanggal_pesanan' => $this->order->tanggal_pesanan,
            'jam_pesanan' => '10:30', 'status' => 'terjadwal',
        ]);
        $this->start();
        $this->assertSame(1, DB::table('transaksi_midtrans')->count());
        $this->postJson('/api/pelanggan/pesanan/nail-art', [
            'id_layanan' => $this->order->id_layanan, 'tanggal_pesanan' => $this->order->tanggal_pesanan,
            'jam_pesanan' => '10:00', 'bagian_kuku' => 'Tangan',
        ])->assertUnprocessable();
    }

    public function test_reversed_payment_is_not_sent_from_pending_notification_queue(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        app(PembayaranMidtransService::class)->notification($attempt->midtrans_order_id);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'refund'));
        app(PembayaranMidtransService::class)->notification($attempt->midtrans_order_id);
        config(['services.fonnte.token' => 'test-only']);
        app(NotifikasiDpService::class)->sendPending();
        Http::assertNothingSent();
        $this->assertSame('skipped', DB::table('notifikasi_dp')->value('status'));
    }

    public function test_phone_or_provider_failure_keeps_payment_committed(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        app(PembayaranMidtransService::class)->notification($attempt->midtrans_order_id);
        config(['services.fonnte.token' => 'test-only']);
        app(NotifikasiDpService::class)->sendPending();
        $this->assertSame('failed', DB::table('notifikasi_dp')->value('status'));
        $this->assertSame('terverifikasi', $this->order->pembayaran()->first()->status_verifikasi);
        Http::assertNothingSent();
    }
}
