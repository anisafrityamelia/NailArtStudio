<?php

namespace Tests\Feature;

use App\Models\Pembayaran;
use App\Models\TransaksiMidtrans;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\Support\MidtransApiTestCase;

class PembayaranMidtransApiTest extends MidtransApiTestCase
{
    public function test_guest_cannot_create_payment(): void
    {
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])->assertUnauthorized();
    }

    public function test_admin_cannot_use_customer_payment_endpoint(): void
    {
        $admin = User::create(['nama_pengguna' => 'Admin', 'email' => 'admin@example.test', 'password' => 'password', 'role' => 'admin']);
        Sanctum::actingAs($admin);
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])->assertForbidden();
    }

    public function test_customer_cannot_access_someone_elses_order(): void
    {
        $other = User::create(['nama_pengguna' => 'Other', 'email' => 'other@example.test', 'password' => 'password', 'role' => 'pelanggan']);
        Sanctum::actingAs($other);
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])->assertNotFound();
        $this->getJson($this->statusUrl())->assertNotFound();
        $this->getJson('/api/pelanggan/pesanan/'.$this->order->id_pesanan)->assertNotFound();
        $this->postJson($this->retryUrl())->assertNotFound();
        $this->assertSame(0, Pembayaran::count());
    }

    public function test_order_id_is_validated(): void
    {
        Sanctum::actingAs($this->customer);
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => -1])->assertUnprocessable();
    }

    public function test_amount_and_status_from_client_are_ignored_and_clicks_reuse_checkout(): void
    {
        $this->expectCheckout();
        Sanctum::actingAs($this->customer);
        $request = ['id_pesanan' => $this->order->id_pesanan, 'gross_amount' => 1, 'transaction_status' => 'settlement'];
        $first = $this->postJson('/api/pelanggan/pembayaran/snap', $request)->assertOk()
            ->assertJsonPath('data.nominal_dp', 50000)->assertJsonPath('data.is_paid', false);
        $this->postJson('/api/pelanggan/pembayaran/snap', $request)->assertOk()
            ->assertJsonPath('data.midtrans_order_id', $first->json('data.midtrans_order_id'));
        $this->assertSame(1, Pembayaran::count());
        $this->assertSame(1, TransaksiMidtrans::count());
        $this->assertSame(50000, Pembayaran::first()->nominal_pembayaran);
        $this->assertSame(600, TransaksiMidtrans::first()->snap_expires_at->timestamp - now()->timestamp);
        $this->assertStringContainsString('no-store', $first->headers->get('Cache-Control'));
    }

    public function test_checkout_failure_does_not_leave_partial_payment_or_leak_exception(): void
    {
        Sanctum::actingAs($this->customer);
        $this->gateway->shouldReceive('createDpTransaction')->once()->andThrow(new RuntimeException('private-key-sensitive'));
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])
            ->assertStatus(502)->assertDontSee('private-key-sensitive');
        $this->assertSame(0, Pembayaran::count());
        $this->assertSame(0, TransaksiMidtrans::count());
    }

    public function test_paid_and_cancelled_orders_cannot_start_checkout(): void
    {
        Sanctum::actingAs($this->customer);
        foreach (['terjadwal', 'diproses', 'selesai', 'dibatalkan'] as $status) {
            $this->order->update(['status' => $status]);
            $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])->assertConflict();
        }
    }

    public function test_manual_payment_is_not_replaced(): void
    {
        Sanctum::actingAs($this->customer);
        $this->order->pembayaran()->create(['kode_pembayaran' => 'DP-MANUAL', 'nominal_pembayaran' => 50000]);
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])->assertConflict();
        $this->assertSame('manual', Pembayaran::first()->payment_provider);
    }

    public function test_no_payment_method_yet_returns_unpaid_status_on_midtrans_404(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->with($attempt->midtrans_order_id)->once()->andThrow(new RuntimeException('not found', 404));
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', false)->assertJsonPath('data.transaction_status', null);
    }

    public function test_success_is_verified_and_idempotent_without_changing_final_price(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->twice()->andReturn($this->remote($attempt, 'settlement'));
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', true)
            ->assertJsonPath('data.status_pesanan', 'terjadwal')->assertJsonPath('data.snap_token', null);
        $verifiedAt = Pembayaran::first()->tanggal_verifikasi;
        $this->travel(1)->minutes();
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', true);
        $this->assertSame($verifiedAt, Pembayaran::first()->tanggal_verifikasi);
        $this->assertSame(175000, $this->order->fresh()->harga_final);
        $this->assertNotNull(TransaksiMidtrans::first()->paid_at);
        $this->postJson($this->retryUrl())->assertConflict();
        $this->assertSame(1, TransaksiMidtrans::count());
    }

    public function test_press_on_payment_moves_order_to_processing(): void
    {
        $this->order->update(['tanggal_pesanan' => null, 'jam_pesanan' => null]);
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.status_pesanan', 'diproses');
    }

    public function test_wrong_amount_order_currency_and_missing_transaction_id_cannot_mark_paid(): void
    {
        $attempt = $this->start();
        foreach ([['gross_amount' => '1.00'], ['order_id' => 'OTHER'], ['currency' => 'USD'], ['transaction_id' => null]] as $override) {
            $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn((object) array_merge((array) $this->remote($attempt, 'settlement'), $override));
            $this->getJson($this->statusUrl())->assertStatus(502);
            $this->assertNotSame('terverifikasi', Pembayaran::first()->status_verifikasi);
            $this->assertSame('menunggu_pembayaran', $this->order->fresh()->status);
        }
    }

    public function test_capture_requires_accepted_fraud_status(): void
    {
        $attempt = $this->start();
        $challenge = $this->remote($attempt, 'capture');
        $challenge->fraud_status = 'challenge';
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($challenge);
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', false);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'capture'));
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', true);
    }

    public function test_retry_pending_does_not_create_second_attempt(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'pending'));
        $this->postJson($this->retryUrl())->assertOk()->assertJsonPath('data.midtrans_order_id', $attempt->midtrans_order_id)
            ->assertJsonPath('data.can_retry', false);
        $this->assertSame(1, TransaksiMidtrans::count());
    }

    public function test_expired_attempt_is_retained_and_retry_creates_new_order_id(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'expire'));
        $this->expectCheckout();
        $response = $this->postJson($this->retryUrl())->assertOk();
        $this->assertNotSame($attempt->midtrans_order_id, $response->json('data.midtrans_order_id'));
        $this->assertSame('expire', $attempt->fresh()->transaction_status);
        $this->assertSame(2, TransaksiMidtrans::count());
        $this->assertSame(1, Pembayaran::count());
    }

    public function test_status_check_before_retry_can_discover_success(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        $this->postJson($this->retryUrl())->assertOk()->assertJsonPath('data.is_paid', true);
        $this->assertSame(1, TransaksiMidtrans::count());
    }

    public function test_gateway_outage_during_retry_does_not_create_new_transaction(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andThrow(new RuntimeException('sensitive-upstream-error'));
        $this->postJson($this->retryUrl())->assertStatus(502)->assertDontSee('sensitive-upstream-error');
        $this->assertSame(1, TransaksiMidtrans::count());
        $this->assertNull($attempt->fresh()->transaction_status);
    }

    public function test_local_expiry_does_not_override_pending_va(): void
    {
        $attempt = $this->start();
        $attempt->update(['snap_expires_at' => now()->subMinute()]);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'pending'));
        $this->postJson($this->retryUrl())->assertOk()->assertJsonPath('data.can_retry', false)->assertJsonPath('data.snap_token', null);
        $this->assertSame(1, TransaksiMidtrans::count());
    }

    public function test_unused_expired_snap_can_be_retried_when_get_status_is_404(): void
    {
        $attempt = $this->start();
        $attempt->update(['snap_expires_at' => now()->subMinute()]);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andThrow(new RuntimeException('not found', 404));
        $this->expectCheckout();
        $this->postJson($this->retryUrl())->assertOk();
        $this->assertSame(2, TransaksiMidtrans::count());
    }

    public function test_environment_switch_blocks_checkout_status_and_retry(): void
    {
        $this->start();
        config(['midtrans.is_production' => true]);
        $this->getJson($this->statusUrl())->assertConflict();
        $this->postJson($this->retryUrl())->assertConflict();
        $this->postJson('/api/pelanggan/pembayaran/snap', ['id_pesanan' => $this->order->id_pesanan])->assertConflict();
    }

    public function test_manual_endpoint_cannot_overwrite_midtrans_payment(): void
    {
        $this->start();
        $image = UploadedFile::fake()->createWithContent('proof.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='));
        $this->postJson('/api/pelanggan/pembayaran', ['id_pesanan' => $this->order->id_pesanan, 'bukti_pembayaran' => $image])->assertStatus(410);
        $this->assertSame(1, Pembayaran::count());
        $this->assertSame('midtrans', Pembayaran::first()->payment_provider);
    }

    public function test_manual_endpoint_cannot_pay_someone_elses_order(): void
    {
        $other = User::create(['nama_pengguna' => 'Other', 'email' => 'other@example.test', 'password' => 'password', 'role' => 'pelanggan']);
        Sanctum::actingAs($other);
        $image = UploadedFile::fake()->createWithContent('proof.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='));
        $this->postJson('/api/pelanggan/pembayaran', ['id_pesanan' => $this->order->id_pesanan, 'bukti_pembayaran' => $image])->assertStatus(410);
        $this->assertSame(0, Pembayaran::count());
    }

    public function test_inputting_final_price_does_not_verify_pending_midtrans_payment(): void
    {
        $this->start();
        $admin = User::create(['nama_pengguna' => 'Admin', 'email' => 'admin@example.test', 'password' => 'password', 'role' => 'admin']);
        Sanctum::actingAs($admin);
        $this->putJson('/api/admin/pesanan/'.$this->order->id_pesanan.'/status-aktif', [
            'status' => 'menunggu_pembayaran', 'harga_final' => 180000,
        ])->assertConflict();
        $this->assertNotSame('terverifikasi', Pembayaran::first()->status_verifikasi);
        $this->assertNull(Pembayaran::first()->tanggal_verifikasi);
        $this->assertSame(175000, $this->order->fresh()->harga_final);
    }

    public function test_stale_pending_status_does_not_undo_success(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', true);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'pending'));
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', true)
            ->assertJsonPath('data.transaction_status', 'settlement');
    }

    public function test_confirmed_payment_reversal_is_recorded_without_erasing_final_price(): void
    {
        $attempt = $this->start();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        $this->getJson($this->statusUrl())->assertOk();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'deny'));
        $this->getJson($this->statusUrl())->assertOk()->assertJsonPath('data.is_paid', false);
        $this->assertSame('ditolak', Pembayaran::first()->status_verifikasi);
        $this->assertSame(175000, $this->order->fresh()->harga_final);
    }
}
