<?php

use App\Models\TransaksiMidtrans;
use App\Services\NotifikasiDpService;
use App\Services\PembayaranMidtransService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schedule;

Artisan::command('midtrans:sync-pending', function () {
    $attempts = TransaksiMidtrans::where('is_production', (bool) config('midtrans.is_production'))
        ->where(function ($query) {
            $query->whereNull('transaction_status')->orWhereIn('transaction_status', ['pending', 'authorize']);
        })->where('snap_expires_at', '<=', now())->orderBy('last_synced_at')->limit(100)->get();
    $failed = 0;
    foreach ($attempts as $attempt) {
        try {
            app(PembayaranMidtransService::class)->reconcile($attempt->getKey());
        } catch (Throwable $exception) {
            $failed++;
            Log::warning('Sinkronisasi DP tertunda', ['attempt_id' => $attempt->getKey()]);
        }
    }
    $this->info('Diperiksa '.$attempts->count().' transaksi; gagal '.$failed.'.');
})->purpose('Periksa pembayaran melewati batas waktu tanpa melepaskan slot pending secara prematur');

Artisan::command('midtrans:send-dp-notifications', function () {
    $sent = app(NotifikasiDpService::class)->sendPending();
    $this->info('Notifikasi DP diterima penyedia: '.$sent.'.');
})->purpose('Kirim antrean WhatsApp DP berhasil satu kali per pembayaran');

Schedule::command('midtrans:sync-pending')->everyMinute()->withoutOverlapping();
Schedule::command('midtrans:send-dp-notifications')->everyMinute()->withoutOverlapping();

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');
