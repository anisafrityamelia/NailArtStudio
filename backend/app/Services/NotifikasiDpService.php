<?php

namespace App\Services;

use App\Models\Pembayaran;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class NotifikasiDpService
{
    public function enqueue(Pembayaran $payment): void
    {
        DB::table('notifikasi_dp')->insertOrIgnore([
            'id_pembayaran' => $payment->id_pembayaran, 'status' => 'pending',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function sendPending(): int
    {
        if (! config('services.fonnte.token')) {
            return 0;
        }
        $sent = 0;
        foreach (DB::table('notifikasi_dp')->where('status', 'pending')->orderBy('id')->limit(50)->get() as $notification) {
            // Klaim permanen sebelum HTTP. Hasil ambigu tidak diulang otomatis.
            if (! DB::table('notifikasi_dp')->where('id', $notification->id)->where('status', 'pending')
                ->update(['status' => 'sending', 'updated_at' => now()])) {
                continue;
            }
            $payment = Pembayaran::with('pesanan.pengguna', 'pesanan.layanan')->find($notification->id_pembayaran);
            $order = $payment?->pesanan;
            if (! $order || $payment->status_verifikasi !== 'terverifikasi') {
                DB::table('notifikasi_dp')->where('id', $notification->id)->update(['status' => 'skipped', 'updated_at' => now()]);

                continue;
            }
            $message = 'Halo '.($order->pengguna?->nama_pengguna ?? 'Pelanggan').", DP kamu berhasil dibayar.\n\n"
                .'Kode Pesanan: '.$order->kode_pesanan."\n"
                .'Layanan: '.($order->layanan?->nama_layanan ?? '-')."\n"
                .'DP: Rp'.number_format($payment->nominal_pembayaran, 0, ',', '.')."\n";
            $message .= $order->status === 'terjadwal'
                ? 'Jadwal: '.$order->tanggal_pesanan.' pukul '.substr($order->jam_pesanan, 0, 5)." WIB\n"
                : ($order->status === 'menunggu_konfirmasi' ? "Jadwal perlu dikonfirmasi admin studio.\n" : 'Status: '.ucwords(str_replace('_', ' ', $order->status))."\n");
            $message .= "\nDP sudah termasuk harga final. Sisa pembayaran dilakukan di studio. Harga final dapat dilihat pada detail pesanan setelah ditentukan admin.";
            $ok = FonnteService::sendMessage($order->pengguna?->no_hp, $message);
            DB::table('notifikasi_dp')->where('id', $notification->id)->update([
                'status' => $ok ? 'sent' : 'failed', 'sent_at' => $ok ? now() : null, 'updated_at' => now(),
            ]);
            if ($ok) {
                $sent++;
            } else {
                Log::warning('Notifikasi DP perlu diperiksa', ['notification_id' => $notification->id]);
            }
        }

        return $sent;
    }
}
