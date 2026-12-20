<?php

namespace Tests\Feature;

use App\Models\Pembayaran;
use App\Models\TransaksiMidtrans;
use App\Services\PembayaranMidtransService;
use RuntimeException;
use Tests\Support\MidtransApiTestCase;

class MidtransNotificationTest extends MidtransApiTestCase
{
    private const URL = '/api/midtrans/notification';

    public function test_signed_settlement_updates_dp_without_login_or_customer_polling(): void
    {
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->with($attempt->midtrans_order_id)->andReturn($this->remote($attempt, 'settlement'));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertOk()->assertJson(['message' => 'Notifikasi diterima.'])
            ->assertDontSee('private-token')->assertDontSee('Pelanggan Tes');
        $this->assertSame('terverifikasi', Pembayaran::first()->status_verifikasi);
        $this->assertSame('terjadwal', $this->order->fresh()->status);
        $this->assertSame(175000, $this->order->fresh()->harga_final);
        $this->assertNotNull($attempt->fresh()->paid_at);
    }

    public function test_duplicate_notifications_do_not_duplicate_payment_or_change_first_paid_time(): void
    {
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->twice()->andReturn($this->remote($attempt, 'settlement'));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertOk();
        $paidAt = $attempt->fresh()->paid_at->toIso8601String();
        $verifiedAt = Pembayaran::first()->tanggal_verifikasi;
        $this->travel(2)->minutes();
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertOk();
        $this->assertSame($paidAt, $attempt->fresh()->paid_at->toIso8601String());
        $this->assertSame($verifiedAt, Pembayaran::first()->tanggal_verifikasi);
        $this->assertSame(1, Pembayaran::count());
        $this->assertSame(1, TransaksiMidtrans::count());
    }

    public function test_invalid_signature_is_rejected_before_calling_gateway(): void
    {
        $attempt = $this->attempt();
        $body = $this->notificationBody($attempt);
        $body['signature_key'] = str_repeat('0', 128);
        $this->gateway->shouldNotReceive('getTransactionStatus');
        $this->postJson(self::URL, $body)->assertUnauthorized();
        $this->assertNull($attempt->fresh()->transaction_status);
    }

    public function test_tampered_amount_invalidates_signature(): void
    {
        $attempt = $this->attempt();
        $body = $this->notificationBody($attempt);
        $body['gross_amount'] = '1.00';
        $this->gateway->shouldNotReceive('getTransactionStatus');
        $this->postJson(self::URL, $body)->assertUnauthorized();
    }

    public function test_missing_secret_requires_retry_instead_of_accepting_notification(): void
    {
        $attempt = $this->attempt();
        $body = $this->notificationBody($attempt);
        config(['midtrans.signature_secret_key' => '']);
        $this->postJson(self::URL, $body)->assertStatus(503);
        $this->assertNotSame('terverifikasi', Pembayaran::first()->status_verifikasi);
    }

    public function test_malformed_notification_and_non_json_request_are_rejected(): void
    {
        $this->postJson(self::URL, [])->assertUnprocessable();
        $this->post(self::URL, ['order_id' => 'test'])->assertStatus(415);
    }

    public function test_signed_example_order_not_in_database_is_acknowledged(): void
    {
        $body = ['order_id' => 'MIDTRANS-EXAMPLE', 'status_code' => '200', 'gross_amount' => '50000.00'];
        $body['signature_key'] = $this->signature($body);
        $this->gateway->shouldNotReceive('getTransactionStatus');
        $this->postJson(self::URL, $body)->assertOk();
        $this->assertSame(0, Pembayaran::count());
    }

    public function test_json_without_accept_header_still_returns_json_validation_error(): void
    {
        $this->call('POST', self::URL, [], [], [], ['CONTENT_TYPE' => 'application/json'], '{}')
            ->assertUnprocessable()->assertHeader('Content-Type', 'application/json');
    }

    public function test_claimed_success_in_body_does_not_override_gateway_pending_status(): void
    {
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'pending'));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertOk();
        $this->assertSame('pending', $attempt->fresh()->transaction_status);
        $this->assertSame('menunggu_pembayaran', $this->order->fresh()->status);
        $this->assertNotSame('terverifikasi', Pembayaran::first()->status_verifikasi);
    }

    public function test_gateway_failure_is_retryable_and_does_not_commit_partial_updates(): void
    {
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andThrow(new RuntimeException('private-upstream-details'));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertStatus(503)->assertDontSee('private-upstream-details');
        $this->assertNull($attempt->fresh()->transaction_status);
        $this->assertNull($attempt->fresh()->paid_at);
    }

    public function test_gateway_404_for_known_notification_requires_retry(): void
    {
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andThrow(new RuntimeException('not found', 404));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertStatus(503);
        $this->assertNull($attempt->fresh()->transaction_status);
    }

    public function test_wrong_gateway_amount_merchant_or_order_cannot_verify_dp(): void
    {
        $attempt = $this->attempt();
        foreach ([['gross_amount' => '1.00'], ['merchant_id' => 'OTHER-MERCHANT'], ['order_id' => 'OTHER-ORDER'], ['status_code' => '201']] as $override) {
            $response = (object) array_merge((array) $this->remote($attempt, 'settlement'), $override);
            $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($response);
            $this->postJson(self::URL, $this->notificationBody($attempt))->assertStatus(503);
            $this->assertNotSame('terverifikasi', Pembayaran::first()->status_verifikasi);
        }
    }

    public function test_expiry_notification_updates_attempt_but_keeps_order_available_for_retry(): void
    {
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'expire'));
        $this->postJson(self::URL, $this->notificationBody($attempt, 'expire'))->assertOk();
        $this->assertSame('expire', $attempt->fresh()->transaction_status);
        $this->assertSame('menunggu_pembayaran', $this->order->fresh()->status);
    }

    public function test_press_on_is_processed_automatically_after_signed_settlement(): void
    {
        $this->order->update(['tanggal_pesanan' => null, 'jam_pesanan' => null]);
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertOk();
        $this->assertSame('diproses', $this->order->fresh()->status);
    }

    public function test_delayed_pending_notification_cannot_undo_success(): void
    {
        $attempt = $this->attempt();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertOk();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'pending'));
        $this->postJson(self::URL, $this->notificationBody($attempt, 'pending'))->assertOk();
        $this->assertSame('settlement', $attempt->fresh()->transaction_status);
        $this->assertSame('terverifikasi', Pembayaran::first()->status_verifikasi);
    }

    public function test_older_expired_attempt_cannot_undo_success_of_new_attempt(): void
    {
        $old = $this->attempt();
        $new = $this->anotherAttempt($old);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($new, 'settlement'));
        $this->postJson(self::URL, $this->notificationBody($new))->assertOk();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($old, 'expire'));
        $this->postJson(self::URL, $this->notificationBody($old, 'expire'))->assertOk();
        $this->assertSame('expire', $old->fresh()->transaction_status);
        $this->assertSame('terverifikasi', Pembayaran::first()->status_verifikasi);
        $this->assertSame('terjadwal', $this->order->fresh()->status);
    }

    public function test_late_success_of_old_attempt_is_visible_even_when_new_attempt_expires(): void
    {
        $old = $this->attempt();
        $new = $this->anotherAttempt($old);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($old, 'settlement'));
        $this->postJson(self::URL, $this->notificationBody($old))->assertOk();
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($new, 'expire'));
        $result = app(PembayaranMidtransService::class)->status($this->order->id_pesanan, $this->customer);
        $this->assertTrue($result['is_paid']);
        $this->assertSame($old->midtrans_order_id, $result['midtrans_order_id']);
        $this->assertSame('settlement', $result['transaction_status']);
    }

    public function test_reversal_does_not_clear_another_successful_attempt(): void
    {
        $old = $this->attempt();
        $new = $this->anotherAttempt($old);
        foreach ([$old, $new] as $attempt) {
            $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
            $this->postJson(self::URL, $this->notificationBody($attempt))->assertOk();
        }
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($old, 'deny'));
        $this->postJson(self::URL, $this->notificationBody($old, 'deny'))->assertOk();
        $this->assertSame('terverifikasi', Pembayaran::first()->status_verifikasi);
    }

    public function test_changed_transaction_id_is_rejected(): void
    {
        $attempt = $this->attempt();
        $attempt->update(['transaction_id' => 'original-id']);
        $this->gateway->shouldReceive('getTransactionStatus')->once()->andReturn($this->remote($attempt, 'settlement'));
        $this->postJson(self::URL, $this->notificationBody($attempt))->assertStatus(503);
        $this->assertSame('original-id', $attempt->fresh()->transaction_id);
    }

    private function attempt(): TransaksiMidtrans
    {
        $payment = $this->order->pembayaran()->create([
            'kode_pembayaran' => 'DP-TEST-WEBHOOK', 'nominal_pembayaran' => 50000,
            'payment_provider' => 'midtrans',
        ]);

        return $payment->transaksiMidtrans()->create([
            'midtrans_order_id' => 'DP-WEBHOOK-1', 'gross_amount' => 50000,
            'is_production' => false, 'snap_token' => 'private-token', 'snap_expires_at' => now()->addMinutes(10),
        ]);
    }

    private function anotherAttempt(TransaksiMidtrans $old): TransaksiMidtrans
    {
        return $old->pembayaran->transaksiMidtrans()->create([
            'midtrans_order_id' => 'DP-WEBHOOK-2', 'gross_amount' => 50000,
            'is_production' => false, 'snap_expires_at' => now()->addMinutes(10),
        ]);
    }

    private function notificationBody(TransaksiMidtrans $attempt, string $status = 'settlement'): array
    {
        $body = [
            'order_id' => $attempt->midtrans_order_id, 'status_code' => '200',
            'gross_amount' => '50000.00', 'transaction_status' => $status,
        ];
        $body['signature_key'] = $this->signature($body);

        return $body;
    }

    private function signature(array $body): string
    {
        return hash('sha512', $body['order_id'].$body['status_code'].$body['gross_amount'].config('midtrans.signature_secret_key'));
    }
}
