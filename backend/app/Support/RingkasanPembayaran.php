<?php

namespace App\Support;

use App\Models\Pesanan;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Collection;

class RingkasanPembayaran
{
    public static function attach(Pesanan|Collection $orders): Pesanan|Collection
    {
        $orders->loadMissing('pembayaran.transaksiMidtrans');
        if ($orders instanceof Collection) {
            $orders->each(fn (Pesanan $order) => $order->append('ringkasan_pembayaran'));
        } else {
            $orders->append('ringkasan_pembayaran');
        }

        return $orders;
    }

    public static function make(Pesanan $order): array
    {
        $order->loadMissing('pembayaran.transaksiMidtrans');
        $payment = $order->getRelation('pembayaran');
        $attempts = $payment?->getRelation('transaksiMidtrans') ?? collect();
        $paid = $payment?->status_verifikasi === 'terverifikasi';
        $successful = $attempts->filter(fn ($attempt) => ($attempt->transaction_status === 'settlement' && in_array($attempt->fraud_status, [null, 'accept'], true))
            || ($attempt->transaction_status === 'capture' && $attempt->fraud_status === 'accept')
        )->sortBy('id_transaksi_midtrans')->first();
        $latest = $attempts->sortByDesc('id_transaksi_midtrans')->first();
        $attempt = ($paid ? $successful : null) ?? $latest;
        $final = $order->harga_final !== null ? (int) $order->harga_final : null;
        $received = $paid ? (int) $payment->nominal_pembayaran : 0;
        $paidAt = $attempt?->paid_at?->toIso8601String();
        if (! $paidAt && $paid && $payment?->tanggal_pembayaran) {
            $paidAt = Carbon::parse($payment->tanggal_pembayaran, config('app.timezone'))->toIso8601String();
        }

        return [
            'provider' => $payment?->payment_provider,
            'kode_pembayaran' => $payment?->kode_pembayaran,
            'is_paid' => $paid,
            'status_verifikasi' => $payment?->status_verifikasi,
            'nominal_dp' => (int) ($payment?->nominal_pembayaran ?? config('midtrans.dp_amount')),
            'dp_diterima' => $received,
            'harga_final' => $final,
            'sisa_pembayaran' => $final === null ? null : max(0, $final - $received),
            'selisih_dp' => $final === null ? 0 : max(0, $received - $final),
            'transaction_status' => $attempt?->transaction_status,
            'payment_type' => $attempt?->payment_type,
            'midtrans_order_id' => $attempt?->midtrans_order_id,
            'transaction_id' => $attempt?->transaction_id,
            'paid_at' => $paidAt,
        ];
    }
}
