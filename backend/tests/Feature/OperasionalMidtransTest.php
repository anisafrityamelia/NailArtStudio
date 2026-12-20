<?php

namespace Tests\Feature;

use App\Models\Pesanan;
use App\Models\User;
use App\Services\NotifikasiDpService;
use App\Services\PembayaranMidtransService;
use App\Services\SlotBookingService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Support\MidtransApiTestCase;

class OperasionalMidtransTest extends MidtransApiTestCase
{
    private function newOrder(array $extra = []): Pesanan
    {
        return Pesanan::create(array_merge([
            'kode_pesanan' => 'ORD-OTHER-'.uniqid(), 'id_pengguna' => $this->customer->getKey(),
            'id_layanan' => $this->order->id_layanan, 'tanggal_pesanan' => $this->order->tanggal_pesanan,
            'jam_pesanan' => '10:30', 'status' => 'terjadwal',
        ], $extra));
    }

    private function settle(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->andReturn($this->remote($attempt, 'settlement'));
        app(PembayaranMidtransService::class)->notification($attempt->midtrans_order_id);
    }

    public function test_unpaid_order_holds_slot_then_releases_when_no_checkout_was_created(): void
    {
        $this->assertSame(1, app(SlotBookingService::class)->reserving()->count());
        $this->travel(11)->minutes();
        $this->assertSame(0, app(SlotBookingService::class)->reserving()->count());
    }

    public function test_pending_gateway_holds_slot_until_confirmed_expired(): void
    {
        $attempt = $this->start();
        $attempt->update(['transaction_status' => 'pending']);
        $this->travel(11)->minutes();
        $this->assertSame(1, app(SlotBookingService::class)->reserving()->count());
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'expire'));
        $this->artisan('midtrans:sync-pending')->assertSuccessful();
        $this->assertSame(0, app(SlotBookingService::class)->reserving()->count());
        $this->assertSame('menunggu_pembayaran', $this->order->fresh()->status);
    }

    public function test_unused_snap_is_reconciled_and_gateway_failure_keeps_slot(): void
    {
        $attempt = $this->start();
        $this->travel(11)->minutes();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andThrow(new \RuntimeException('offline'));
        $this->artisan('midtrans:sync-pending')->assertSuccessful();
        $this->assertSame(1, app(SlotBookingService::class)->reserving()->count());
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andThrow(new \RuntimeException('not found', 404));
        $this->artisan('midtrans:sync-pending')->assertSuccessful();
        $this->assertSame(0, app(SlotBookingService::class)->reserving()->count());
    }

    public function test_booking_endpoint_and_checkout_reject_overlapping_full_slot(): void
    {
        $this->newOrder();
        Sanctum::actingAs($this->customer);
        $this->postJson('/api/pelanggan/pesanan/nail-art', [
            'id_layanan' => $this->order->id_layanan, 'tanggal_pesanan' => $this->order->tanggal_pesanan,
            'jam_pesanan' => '10:00', 'bagian_kuku' => 'Tangan',
        ])->assertUnprocessable()->assertJsonValidationErrors('jam_pesanan');
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->getKey()])->assertUnprocessable();
        $this->assertSame(0, DB::table('pembayaran')->count());
    }

    public function test_slot_api_shares_reservation_rules_and_release(): void
    {
        Sanctum::actingAs($this->customer);
        $url = '/api/pelanggan/slot-booking?tanggal='.$this->order->tanggal_pesanan.'&id_layanan='.$this->order->id_layanan;
        $slots = collect($this->getJson($url)->assertOk()->json('data'));
        $this->assertFalse($slots->firstWhere('jam', '10:00')['tersedia']);
        $this->travel(11)->minutes();
        $slots = collect($this->getJson($url)->assertOk()->json('data'));
        $this->assertTrue($slots->firstWhere('jam', '10:00')['tersedia']);
    }

    public function test_retry_rechecks_capacity_before_creating_another_checkout(): void
    {
        $attempt = $this->start();
        $attempt->update(['transaction_status' => 'expire']);
        $this->newOrder();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'expire'));
        $this->postJson($this->retryUrl())->assertUnprocessable();
        $this->assertSame(1, DB::table('transaksi_midtrans')->count());
    }

    public function test_late_paid_order_is_verified_but_requires_admin_when_slot_was_taken(): void
    {
        $attempt = $this->start();
        $attempt->update(['transaction_status' => 'expire']);
        $this->newOrder();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        app(PembayaranMidtransService::class)->notification($attempt->midtrans_order_id);
        $this->assertSame('terverifikasi', $this->order->pembayaran()->first()->status_verifikasi);
        $this->assertSame('menunggu_konfirmasi', $this->order->fresh()->status);
        $this->assertSame(1, DB::table('notifikasi_dp')->count());
    }

    public function test_closed_day_and_outside_hours_cannot_be_paid(): void
    {
        Sanctum::actingAs($this->customer);
        $this->order->update(['jam_pesanan' => '18:00']);
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->getKey()])->assertUnprocessable();
        $this->order->update(['jam_pesanan' => '10:00']);
        DB::table('jadwal_khusus')->insert(['tanggal' => $this->order->tanggal_pesanan, 'status_buka' => 'Tutup']);
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->getKey()])->assertUnprocessable();
    }

    public function test_duplicate_gateway_notifications_enqueue_and_send_only_one_whatsapp(): void
    {
        $this->customer->update(['no_hp' => '08123456789']);
        $this->settle();
        app(PembayaranMidtransService::class)->status($this->order->getKey(), $this->customer);
        $this->assertSame(1, DB::table('notifikasi_dp')->count());
        Http::assertNothingSent();
        config(['services.fonnte.token' => 'test-only']);
        Http::fake(['api.fonnte.com/*' => Http::response(['status' => true])]);
        $this->artisan('midtrans:send-dp-notifications')->assertSuccessful();
        $this->artisan('midtrans:send-dp-notifications')->assertSuccessful();
        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => $request['target'] === '628123456789' && str_contains($request['message'], 'Rp50.000')
            && str_contains($request['message'], 'Jadwal:') && ! str_contains($request['message'], '175.000'));
        $this->assertSame('sent', DB::table('notifikasi_dp')->value('status'));
    }

    public function test_provider_rejection_or_missing_token_does_not_claim_success_or_send_again(): void
    {
        $this->customer->update(['no_hp' => '08123456789']);
        $this->settle();
        config(['services.fonnte.token' => null]);
        $this->assertSame(0, app(NotifikasiDpService::class)->sendPending());
        $this->assertSame('pending', DB::table('notifikasi_dp')->value('status'));
        config(['services.fonnte.token' => 'test-only']);
        Http::fake(['api.fonnte.com/*' => Http::response(['status' => false])]);
        app(NotifikasiDpService::class)->sendPending();
        app(NotifikasiDpService::class)->sendPending();
        Http::assertSentCount(1);
        $this->assertSame('failed', DB::table('notifikasi_dp')->value('status'));
        $this->assertSame('terverifikasi', $this->order->pembayaran()->first()->status_verifikasi);
    }

    public function test_report_keeps_dp_when_price_unknown_and_never_claims_offline_cash_received(): void
    {
        $this->settle();
        $this->order->update(['harga_final' => null]);
        $this->asAdmin();
        $report = $this->getJson('/api/admin/laporan')->assertOk()->assertJsonPath('data.0.hargaFinal', 'Belum ditentukan');
        $stats = collect($report->json('statistik'))->keyBy('id');
        $this->assertSame('Rp50.000', $stats[3]['nilai']);
        $this->assertCount(6, $stats);
        $this->assertStringContainsString('1 pesanan sudah membayar DP, masih menunggu harga final', $stats[6]['keterangan']);
        $this->assertStringNotContainsString('Total Uang Masuk', $report->getContent());
        $this->order->update(['harga_final' => 175000, 'status' => 'selesai']);
        $report = $this->getJson('/api/admin/laporan')->assertOk()->assertJsonPath('data.0.dp', 'Rp50.000')->assertJsonPath('data.0.pelunasan', 'Rp125.000');
        $stats = collect($report->json('statistik'))->keyBy('id');
        $this->assertSame('Rp50.000', $stats[3]['nilai']);
        $this->assertSame('Rp125.000', $stats[4]['nilai']);
        $this->assertSame('Rp175.000', $stats[5]['nilai']);
    }

    public function test_cancelled_dp_remains_in_report_and_reversal_removes_verified_amount(): void
    {
        $this->settle();
        $this->order->update(['status' => 'dibatalkan']);
        $this->asAdmin();
        $stats = collect($this->getJson('/api/admin/laporan')->assertOk()->json('statistik'))->keyBy('id');
        $this->assertSame('Rp50.000', $stats[3]['nilai']);
        $this->order->pembayaran()->update(['status_verifikasi' => 'ditolak']);
        $stats = collect($this->getJson('/api/admin/laporan')->assertOk()->json('statistik'))->keyBy('id');
        $this->assertSame('Rp0', $stats[3]['nilai']);
    }

    public function test_report_filters_support_end_date_only_and_keep_popularity_for_completed_orders(): void
    {
        $this->settle();
        $this->asAdmin();
        $this->getJson('/api/admin/laporan?tanggal_sampai='.$this->order->tanggal_pesanan)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonCount(0, 'layananTerlaris');
        $this->getJson('/api/admin/laporan?tanggal_mulai='.now()->addDays(3)->toDateString())->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/laporan?layanan=Press%20On')->assertOk()->assertJsonCount(0, 'data');
        $this->order->update(['status' => 'selesai']);
        $this->getJson('/api/admin/laporan')->assertOk()->assertJsonCount(1, 'layananTerlaris');
    }

    private function asAdmin(): void
    {
        Sanctum::actingAs(User::create(['nama_pengguna' => 'Admin', 'email' => 'admin@step8.test', 'password' => 'test-password', 'role' => 'admin']));
    }
}
