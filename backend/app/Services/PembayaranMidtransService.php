<?php

namespace App\Services;

use App\Models\Pembayaran;
use App\Models\PengaturanBooking;
use App\Models\Pesanan;
use App\Models\TransaksiMidtrans;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class PembayaranMidtransService
{
    private const RETRYABLE = ['deny', 'expire', 'cancel', 'failure'];

    public function __construct(private MidtransService $gateway) {}

    public function checkout(int $orderId, User $user, bool $retry = false): array
    {
        // Kunci pesanan menjadi titik serialisasi semua permintaan pembayaran pesanan ini.
        // Token baru baru dikirim setelah transaksi database berhasil di-commit.
        return DB::transaction(function () use ($orderId, $user, $retry) {
            $order = $this->ownedOrder($orderId, $user);
            abort_if($order->status !== 'menunggu_pembayaran', 409, 'Pesanan tidak dapat dibayar pada status ini.');

            $payment = $order->pembayaran()->first();
            if ($payment) {
                abort_if($payment->payment_provider !== 'midtrans', 409, 'Pesanan memiliki pembayaran manual.');
                abort_if($payment->status_verifikasi === 'terverifikasi', 409, 'DP pesanan sudah dibayar.');
            } else {
                $payment = $order->pembayaran()->create([
                    'kode_pembayaran' => 'DP-'.Str::uuid(),
                    'nominal_pembayaran' => (int) config('midtrans.dp_amount'),
                    'payment_provider' => 'midtrans',
                ]);
            }

            $attempt = $payment->transaksiMidtrans()->latest('id_transaksi_midtrans')->first();
            if ($attempt) {
                $this->ensureEnvironment($attempt);
                if ($retry) {
                    $this->sync($order, $payment, $attempt);
                    if ($payment->status_verifikasi === 'terverifikasi') {
                        return $this->present($order, $payment, $attempt);
                    }
                }
                if (! in_array($attempt->transaction_status, self::RETRYABLE, true)) {
                    // Pending VA masih bisa dibayar walaupun halaman Snap sudah kedaluwarsa.
                    // Jangan membuat percobaan lain berdasarkan jam lokal saja.
                    return $this->present($order, $payment, $attempt);
                }
                abort_unless($retry, 409, 'Gunakan pembayaran ulang untuk transaksi yang sudah berakhir.');
            }

            $startedAt = now();
            app(SlotBookingService::class)->assertAvailable($order);
            $gatewayOrderId = 'DP-'.Str::uuid();
            $result = $this->gatewayCall(fn () => $this->gateway->createDpTransaction($gatewayOrderId, [
                'first_name' => $user->nama_pengguna,
                'email' => $user->email,
                'phone' => $user->no_hp,
            ]));
            if (empty($result->token) || empty($result->redirect_url)) {
                throw new HttpException(502, 'Respons checkout Midtrans tidak lengkap.');
            }

            $attempt = $payment->transaksiMidtrans()->create([
                'midtrans_order_id' => $gatewayOrderId,
                'gross_amount' => (int) config('midtrans.dp_amount'),
                'currency' => 'IDR',
                'is_production' => (bool) config('midtrans.is_production'),
                'snap_token' => $result->token,
                'redirect_url' => $result->redirect_url,
                'snap_expires_at' => $startedAt->addMinutes((int) config('midtrans.snap_expiry_minutes')),
            ]);

            return $this->present($order, $payment, $attempt);
        });
    }

    public function status(int $orderId, User $user): array
    {
        return DB::transaction(function () use ($orderId, $user) {
            $order = $this->ownedOrder($orderId, $user);
            $payment = $order->pembayaran()->first();
            abort_unless($payment && $payment->payment_provider === 'midtrans', 404, 'Pembayaran Midtrans belum dibuat.');
            $attempt = $payment->transaksiMidtrans()->latest('id_transaksi_midtrans')->first();
            abort_unless($attempt, 404, 'Transaksi Midtrans belum dibuat.');
            $this->ensureEnvironment($attempt);
            $this->sync($order, $payment, $attempt);

            return $this->present($order, $payment, $attempt);
        });
    }

    private function ownedOrder(int $orderId, User $user): Pesanan
    {
        $order = Pesanan::where('id_pengguna', $user->id_pengguna)
            ->where('id_pesanan', $orderId)->lockForUpdate()->firstOrFail();
        PengaturanBooking::query()->lockForUpdate()->first();

        return $order;
    }

    public function notification(string $midtransOrderId): void
    {
        $lookup = TransaksiMidtrans::where('midtrans_order_id', $midtransOrderId)->with('pembayaran')->first();
        if (! $lookup || ! $lookup->pembayaran) {
            // Dashboard Midtrans dapat mengirim contoh notifikasi dengan order yang tidak ada.
            return;
        }

        DB::transaction(function () use ($lookup, $midtransOrderId) {
            // Urutan penguncian sama dengan endpoint pelanggan untuk menghindari deadlock.
            $order = Pesanan::whereKey($lookup->pembayaran->id_pesanan)->lockForUpdate()->first();
            if (! $order) {
                return;
            }
            PengaturanBooking::query()->lockForUpdate()->first();
            $payment = $order->pembayaran()->whereKey($lookup->id_pembayaran)->first();
            if (! $payment || $payment->payment_provider !== 'midtrans') {
                return;
            }
            $attempt = $payment->transaksiMidtrans()->where('midtrans_order_id', $midtransOrderId)->lockForUpdate()->first();
            if (! $attempt) {
                return;
            }
            $this->ensureEnvironment($attempt);
            $this->sync($order, $payment, $attempt, true);
        });
    }

    private function ensureEnvironment(TransaksiMidtrans $attempt): void
    {
        abort_if($attempt->is_production !== (bool) config('midtrans.is_production'), 409, 'Environment transaksi berbeda dengan konfigurasi server.');
    }

    public function reconcile(int $attemptId): void
    {
        $lookup = TransaksiMidtrans::with('pembayaran')->findOrFail($attemptId);
        DB::transaction(function () use ($attemptId, $lookup) {
            $order = Pesanan::whereKey($lookup->pembayaran->id_pesanan)->lockForUpdate()->firstOrFail();
            PengaturanBooking::query()->lockForUpdate()->first();
            $payment = $order->pembayaran()->firstOrFail();
            $attempt = $payment->transaksiMidtrans()->whereKey($attemptId)->lockForUpdate()->firstOrFail();
            $this->ensureEnvironment($attempt);
            $this->sync($order, $payment, $attempt);
        });
    }

    private function sync(Pesanan $order, Pembayaran $payment, TransaksiMidtrans $attempt, bool $webhook = false): void
    {
        try {
            $status = $this->gateway->getTransactionStatus($attempt->midtrans_order_id);
        } catch (Throwable $exception) {
            if ($webhook) {
                throw new HttpException(503, 'Status Midtrans belum tersedia.');
            }
            if ((int) $exception->getCode() === 404 && $attempt->transaction_status === null) {
                $attempt->update(['last_synced_at' => now()]);
                if ($attempt->snap_expires_at?->isPast()) {
                    $attempt->update(['transaction_status' => 'expire']);
                }

                return;
            }
            throw new HttpException(502, 'Status pembayaran belum dapat diperiksa. Coba lagi nanti.');
        }

        // Respons harus berasal dari GET Status server dan cocok dengan transaksi lokal.
        if (($status->order_id ?? null) !== $attempt->midtrans_order_id
            || ! is_numeric($status->gross_amount ?? null)
            || (float) $status->gross_amount !== (float) $attempt->gross_amount
            || ($status->currency ?? null) !== 'IDR'
            || empty($status->transaction_id)
            || ($attempt->transaction_id && $attempt->transaction_id !== $status->transaction_id)
            || (isset($status->merchant_id) && config('midtrans.merchant_id') !== ''
                && $status->merchant_id !== config('midtrans.merchant_id'))
            || ! in_array($status->transaction_status ?? null, [
                'pending', 'capture', 'settlement', 'deny', 'cancel', 'expire', 'failure',
                'refund', 'partial_refund', 'chargeback', 'partial_chargeback', 'authorize',
            ], true)) {
            throw new HttpException(502, 'Data transaksi Midtrans tidak sesuai dengan pembayaran.');
        }

        $newStatus = $status->transaction_status;
        $fraudStatus = $status->fraud_status ?? null;
        $paid = ($newStatus === 'settlement' && in_array($fraudStatus, [null, 'accept'], true))
            || ($newStatus === 'capture' && $fraudStatus === 'accept');
        $wasPaid = $payment->status_verifikasi === 'terverifikasi';
        if ($paid && (string) ($status->status_code ?? '') !== '200') {
            throw new HttpException(502, 'Status keberhasilan Midtrans tidak sesuai.');
        }

        // Status pending/authorize yang terlambat tidak boleh menurunkan pembayaran sukses.
        if ($attempt->paid_at && in_array($newStatus, ['pending', 'authorize'], true)) {
            $attempt->update(['last_synced_at' => now()]);

            return;
        }

        $attempt->fill([
            'transaction_id' => $status->transaction_id,
            'transaction_status' => $newStatus,
            'fraud_status' => $fraudStatus,
            'payment_type' => $status->payment_type ?? null,
            'last_synced_at' => now(),
        ]);
        if (! empty($status->expiry_time)) {
            $attempt->expires_at = $this->midtransDate($status->expiry_time);
        }
        if ($paid && ! $attempt->paid_at) {
            $attempt->paid_at = ! empty($status->settlement_time)
                ? $this->midtransDate($status->settlement_time) : now();
        }
        $attempt->save();

        $successful = $this->successfulAttempt($payment);
        if ($successful) {
            $payment->update([
                'status_verifikasi' => 'terverifikasi',
                'tanggal_pembayaran' => $payment->tanggal_pembayaran ?? $successful->paid_at,
                'tanggal_verifikasi' => $payment->tanggal_verifikasi ?? now(),
            ]);
            if ($order->status === 'menunggu_pembayaran') {
                try {
                    app(SlotBookingService::class)->assertAvailable($order);
                    $order->update(['status' => $order->tanggal_pesanan ? 'terjadwal' : 'diproses']);
                } catch (ValidationException $exception) {
                    // DP tetap sah jika pembayaran terlambat, tetapi jangan menjanjikan slot penuh.
                    $order->update(['status' => 'menunggu_konfirmasi', 'catatan_admin' => 'DP berhasil. Jadwal perlu dikonfirmasi ulang oleh admin.']);
                }
            }
            app(NotifikasiDpService::class)->enqueue($payment);
        } elseif ($wasPaid) {
            $payment->update(['status_verifikasi' => 'ditolak']);
            // Harga final dan status pengerjaan dipertahankan untuk penanganan admin.
        }
    }

    private function successfulAttempt(Pembayaran $payment): ?TransaksiMidtrans
    {
        return $payment->transaksiMidtrans()
            ->where('is_production', (bool) config('midtrans.is_production'))
            ->where(function ($query) {
                $query->where(function ($settlement) {
                    $settlement->where('transaction_status', 'settlement')
                        ->where(function ($fraud) {
                            $fraud->whereNull('fraud_status')->orWhere('fraud_status', 'accept');
                        });
                })->orWhere(function ($capture) {
                    $capture->where('transaction_status', 'capture')->where('fraud_status', 'accept');
                });
            })->oldest('id_transaksi_midtrans')->first();
    }

    private function midtransDate(string $value): Carbon
    {
        return Carbon::parse($value, 'Asia/Jakarta')->setTimezone(config('app.timezone'));
    }

    private function gatewayCall(callable $request): object
    {
        try {
            return $request();
        } catch (Throwable $exception) {
            // Jangan mengirim exception SDK karena bisa memuat informasi transaksi.
            throw new HttpException(502, 'Midtrans belum dapat dihubungi. Coba lagi nanti.');
        }
    }

    private function present(Pesanan $order, Pembayaran $payment, TransaksiMidtrans $attempt): array
    {
        $isPaid = $payment->status_verifikasi === 'terverifikasi';
        if ($isPaid) {
            $attempt = $this->successfulAttempt($payment) ?? $attempt;
        }
        $canCheckout = ! $isPaid && $order->status === 'menunggu_pembayaran'
            && ! in_array($attempt->transaction_status, array_merge(self::RETRYABLE, [
                'capture', 'settlement', 'refund', 'partial_refund', 'chargeback', 'partial_chargeback', 'authorize',
            ]), true)
            && ! $attempt->snap_expires_at?->isPast();

        return [
            'id_pesanan' => $order->id_pesanan,
            'id_pembayaran' => $payment->id_pembayaran,
            'midtrans_order_id' => $attempt->midtrans_order_id,
            'nominal_dp' => $attempt->gross_amount,
            'currency' => $attempt->currency,
            'is_production' => $attempt->is_production,
            'transaction_status' => $attempt->transaction_status,
            'payment_type' => $attempt->payment_type,
            'is_paid' => $isPaid,
            'status_pesanan' => $order->status,
            'paid_at' => $attempt->paid_at?->toIso8601String(),
            'expires_at' => $attempt->expires_at?->toIso8601String(),
            'snap_expires_at' => $attempt->snap_expires_at?->toIso8601String(),
            'can_retry' => ! $isPaid && $order->status === 'menunggu_pembayaran'
                && in_array($attempt->transaction_status, self::RETRYABLE, true),
            'snap_token' => $canCheckout ? $attempt->snap_token : null,
            'redirect_url' => $canCheckout ? $attempt->redirect_url : null,
        ];
    }
}
