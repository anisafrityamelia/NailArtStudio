<?php

namespace App\Services;

use App\Models\JadwalKhusus;
use App\Models\KapasitasKhusus;
use App\Models\Layanan;
use App\Models\PengaturanBooking;
use App\Models\Pesanan;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;

class SlotBookingService
{
    public function reserving(): Builder
    {
        return Pesanan::query()->where(function ($query) {
            $query->whereIn('status', ['menunggu_konfirmasi', 'terjadwal', 'diproses', 'siap_diambil', 'selesai'])
                ->orWhere(function ($unpaid) {
                    $unpaid->where('status', 'menunggu_pembayaran')->where(function ($held) {
                        $held->where(function ($new) {
                            $new->whereDoesntHave('pembayaran.transaksiMidtrans')
                                ->where('created_at', '>', now()->subMinutes((int) config('midtrans.snap_expiry_minutes')));
                        })->orWhereHas('pembayaran.transaksiMidtrans', function ($attempt) {
                            // Status gateway yang belum pasti tetap menahan slot sampai diperiksa.
                            $attempt->whereNull('transaction_status')->orWhereIn('transaction_status', ['pending', 'authorize', 'capture', 'settlement']);
                        });
                    });
                });
        });
    }

    public function assertAvailable(Pesanan $order): void
    {
        if (! $order->tanggal_pesanan) {
            return;
        }
        // Semua pembuatan booking, checkout ulang, dan settlement memakai kunci ini.
        $settings = PengaturanBooking::query()->lockForUpdate()->first();
        if (! $settings) {
            throw ValidationException::withMessages(['jam_pesanan' => 'Pengaturan booking belum tersedia.']);
        }
        $date = $order->tanggal_pesanan;
        $special = JadwalKhusus::whereDate('tanggal', $date)->first();
        $capacity = KapasitasKhusus::whereDate('tanggal', $date)->value('jumlah_karyawan') ?? $settings->jumlah_karyawan;
        $service = Layanan::findOrFail($order->id_layanan);
        $start = Carbon::parse($date.' '.$order->jam_pesanan);
        $end = $start->copy()->addMinutes((int) $service->durasi_menit);
        $open = Carbon::parse($date.' '.($special?->jam_buka ?? $settings->jam_buka));
        $close = Carbon::parse($date.' '.($special?->jam_tutup ?? $settings->jam_tutup));
        if ($special?->status_buka === 'Tutup' || $start->isPast() || $start->lt($open) || $end->gt($close)
            || (int) $service->durasi_menit < 1 || (int) $settings->durasi_slot < 1
            || $start->second !== 0 || (int) $open->diffInMinutes($start) % (int) $settings->durasi_slot !== 0) {
            throw ValidationException::withMessages(['jam_pesanan' => 'Jadwal yang dipilih tidak tersedia. Silakan pilih ulang.']);
        }
        $conflicts = $this->reserving()->with('layanan')->whereDate('tanggal_pesanan', $date)
            ->when($order->exists, fn ($query) => $query->whereKeyNot($order->getKey()))->get()
            ->filter(function ($existing) use ($date, $start, $end) {
                if (! $existing->jam_pesanan || ! $existing->layanan) {
                    return false;
                }
                $otherStart = Carbon::parse($date.' '.$existing->jam_pesanan);

                return $start->lt($otherStart->copy()->addMinutes((int) $existing->layanan->durasi_menit)) && $end->gt($otherStart);
            })->count();
        if ($conflicts >= (int) $capacity) {
            throw ValidationException::withMessages(['jam_pesanan' => 'Slot sudah penuh. Silakan pilih jadwal lain sebelum membayar.']);
        }
    }
}
