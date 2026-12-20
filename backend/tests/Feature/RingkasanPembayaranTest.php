<?php

namespace Tests\Feature;

use App\Models\Pembayaran;
use App\Models\User;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Support\MidtransApiTestCase;

class RingkasanPembayaranTest extends MidtransApiTestCase
{
    public function test_customer_list_exposes_unpaid_dp_and_unknown_final_price_without_claiming_zero_balance(): void
    {
        $this->order->update(['harga_final' => null]);
        Sanctum::actingAs($this->customer);
        $this->getJson('/api/pelanggan/pesanan')->assertOk()
            ->assertJsonPath('data.0.ringkasan_pembayaran.is_paid', false)
            ->assertJsonPath('data.0.ringkasan_pembayaran.nominal_dp', 50000)
            ->assertJsonPath('data.0.ringkasan_pembayaran.dp_diterima', 0)
            ->assertJsonPath('data.0.ringkasan_pembayaran.harga_final', null)
            ->assertJsonPath('data.0.ringkasan_pembayaran.sisa_pembayaran', null);
    }

    public function test_customer_detail_and_admin_list_show_midtrans_method_and_remaining_payment(): void
    {
        $this->paidPayment();
        Sanctum::actingAs($this->customer);
        $this->getJson('/api/pelanggan/pesanan/'.$this->order->id_pesanan)->assertOk()
            ->assertJsonPath('data.ringkasan_pembayaran.payment_type', 'bank_transfer')
            ->assertJsonPath('data.ringkasan_pembayaran.dp_diterima', 50000)
            ->assertJsonPath('data.ringkasan_pembayaran.harga_final', 175000)
            ->assertJsonPath('data.ringkasan_pembayaran.sisa_pembayaran', 125000)
            ->assertDontSee('secret-checkout-token')->assertDontSee('private-checkout-url');
        $this->asAdmin();
        $this->getJson('/api/admin/pesanan/aktif')->assertOk()
            ->assertJsonPath('data.0.ringkasan_pembayaran.is_paid', true)
            ->assertJsonPath('data.0.ringkasan_pembayaran.sisa_pembayaran', 125000)
            ->assertDontSee('secret-checkout-token');
    }

    public function test_admin_can_see_unpaid_orders_without_verifying_them(): void
    {
        $this->asAdmin();
        $this->getJson('/api/admin/pesanan/aktif')->assertOk()
            ->assertJsonPath('data.0.status', 'menunggu_pembayaran')
            ->assertJsonPath('data.0.ringkasan_pembayaran.is_paid', false);
    }

    public function test_admin_can_save_price_without_changing_status_or_payment_verification(): void
    {
        $payment = $this->paidPayment();
        $verifiedAt = $payment->tanggal_verifikasi;
        $this->asAdmin();
        $this->putJson($this->editUrl(), ['status' => 'Terjadwal', 'harga_final' => 200000])->assertOk()
            ->assertJsonPath('data.status', 'terjadwal')
            ->assertJsonPath('data.ringkasan_pembayaran.harga_final', 200000)
            ->assertJsonPath('data.ringkasan_pembayaran.sisa_pembayaran', 150000);
        $this->assertSame('terverifikasi', $payment->fresh()->status_verifikasi);
        $this->assertSame($verifiedAt, $payment->fresh()->tanggal_verifikasi);
        Http::assertNothingSent();
    }

    public function test_admin_cannot_set_final_price_without_dp(): void
    {
        $this->asAdmin();
        $this->putJson($this->editUrl(), ['status' => 'Terjadwal', 'harga_final' => 175000])->assertConflict();
        $this->assertSame('menunggu_pembayaran', $this->order->fresh()->status);
    }

    public function test_final_price_must_be_non_negative_whole_rupiah(): void
    {
        $this->paidPayment();
        $this->asAdmin();
        foreach ([-1, 'Rp175.000', 175000.5] as $value) {
            $this->putJson($this->editUrl(), ['status' => 'Terjadwal', 'harga_final' => $value])->assertUnprocessable();
        }
        $this->assertSame(175000, $this->order->fresh()->harga_final);
    }

    public function test_completed_order_requires_final_price(): void
    {
        $this->paidPayment();
        $this->order->update(['harga_final' => null]);
        $this->asAdmin();
        $this->putJson($this->editUrl(), ['status' => 'Selesai'])->assertUnprocessable();
        $this->assertSame('terjadwal', $this->order->fresh()->status);
        $this->putJson($this->editUrl(), ['status' => 'Selesai', 'harga_final' => 175000])->assertOk()
            ->assertJsonPath('data.status', 'selesai')
            ->assertJsonPath('data.ringkasan_pembayaran.sisa_pembayaran', 125000);
    }

    public function test_history_includes_payment_details_and_cannot_be_changed_through_active_endpoint(): void
    {
        $this->paidPayment();
        $this->order->update(['status' => 'selesai']);
        $this->asAdmin();
        $this->getJson('/api/admin/pesanan/riwayat')->assertOk()
            ->assertJsonPath('data.0.ringkasan_pembayaran.dp_diterima', 50000);
        $this->putJson($this->editUrl(), ['status' => 'Terjadwal', 'harga_final' => 190000])->assertConflict();
    }

    public function test_manual_history_still_shows_proof_and_original_status(): void
    {
        $payment = $this->order->pembayaran()->create([
            'kode_pembayaran' => 'DP-LEGACY', 'nominal_pembayaran' => 50000,
            'payment_provider' => 'manual', 'status_verifikasi' => 'menunggu_verifikasi',
            'bukti_pembayaran' => 'bukti-pembayaran/legacy.png',
        ]);
        $this->order->update(['status' => 'menunggu_konfirmasi']);
        Sanctum::actingAs($this->customer);
        $this->getJson('/api/pelanggan/pesanan/'.$this->order->id_pesanan)->assertOk()
            ->assertJsonPath('data.ringkasan_pembayaran.provider', 'manual')
            ->assertJsonPath('data.ringkasan_pembayaran.is_paid', false)
            ->assertJsonPath('data.pembayaran.bukti_pembayaran', 'bukti-pembayaran/legacy.png');
        $this->asAdmin();
        $this->putJson($this->editUrl(), ['status' => 'Terjadwal', 'harga_final' => 175000])->assertOk();
        $this->assertSame('terverifikasi', $payment->fresh()->status_verifikasi);
    }

    public function test_paid_price_below_dp_is_shown_as_difference_without_negative_remaining_payment(): void
    {
        $this->paidPayment();
        $this->order->update(['harga_final' => 30000]);
        Sanctum::actingAs($this->customer);
        $this->getJson('/api/pelanggan/pesanan/'.$this->order->id_pesanan)->assertOk()
            ->assertJsonPath('data.ringkasan_pembayaran.sisa_pembayaran', 0)
            ->assertJsonPath('data.ringkasan_pembayaran.selisih_dp', 20000);
    }

    public function test_zero_final_price_is_preserved(): void
    {
        $this->paidPayment();
        $this->asAdmin();
        $this->putJson($this->editUrl(), ['status' => 'Terjadwal', 'harga_final' => 0])->assertOk()
            ->assertJsonPath('data.ringkasan_pembayaran.harga_final', 0)
            ->assertJsonPath('data.ringkasan_pembayaran.sisa_pembayaran', 0);
    }

    public function test_summary_prefers_successful_attempt_over_a_later_failed_attempt(): void
    {
        $payment = $this->paidPayment();
        $payment->transaksiMidtrans()->create(['midtrans_order_id' => 'DP-LATER', 'gross_amount' => 50000, 'transaction_status' => 'expire']);
        Sanctum::actingAs($this->customer);
        $this->getJson('/api/pelanggan/pesanan/'.$this->order->id_pesanan)->assertOk()
            ->assertJsonPath('data.ringkasan_pembayaran.midtrans_order_id', 'DP-FINANCE-TEST')
            ->assertJsonPath('data.ringkasan_pembayaran.transaction_status', 'settlement');
    }

    public function test_customer_cannot_edit_final_price_and_admin_cannot_rewind_paid_order(): void
    {
        $this->paidPayment();
        Sanctum::actingAs($this->customer);
        $this->putJson($this->editUrl(), ['status' => 'Terjadwal', 'harga_final' => 1])->assertForbidden();
        $this->asAdmin();
        $this->putJson($this->editUrl(), ['status' => 'Menunggu Pembayaran'])->assertConflict();
        $this->putJson($this->editUrl(), ['status' => 'invalid'])->assertUnprocessable();
    }

    private function paidPayment(): Pembayaran
    {
        $this->order->update(['status' => 'terjadwal']);
        $payment = $this->order->pembayaran()->create([
            'kode_pembayaran' => 'DP-FINANCE', 'nominal_pembayaran' => 50000,
            'payment_provider' => 'midtrans', 'status_verifikasi' => 'terverifikasi',
            'tanggal_pembayaran' => '2026-12-20 10:00:00', 'tanggal_verifikasi' => '2026-12-20 10:00:00',
        ]);
        $payment->transaksiMidtrans()->create([
            'midtrans_order_id' => 'DP-FINANCE-TEST', 'transaction_id' => 'finance-test-id',
            'gross_amount' => 50000, 'transaction_status' => 'settlement', 'fraud_status' => 'accept',
            'payment_type' => 'bank_transfer', 'paid_at' => '2026-12-20 10:00:00',
            'snap_token' => 'secret-checkout-token', 'redirect_url' => 'https://example.test/private-checkout-url',
        ]);

        return $payment;
    }

    private function asAdmin(): void
    {
        $admin = User::create(['nama_pengguna' => 'Admin', 'email' => 'finance-admin@example.test', 'password' => 'password', 'role' => 'admin']);
        Sanctum::actingAs($admin);
    }

    private function editUrl(): string
    {
        return '/api/admin/pesanan/'.$this->order->id_pesanan.'/status-aktif';
    }
}
