<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class FonnteService
{
    public static function sendMessage($target, $message)
    {
        try {
            if (! $target || ! config('services.fonnte.token')) {
                Log::warning('Fonnte belum dikonfigurasi atau nomor tujuan kosong');

                return false;
            }

            $target = self::formatNomor($target);

            $response = Http::withHeaders([
                'Authorization' => config('services.fonnte.token'),
            ])->connectTimeout(5)->timeout(10)->asForm()->post('https://api.fonnte.com/send', [
                'target' => $target,
                'message' => $message,
            ]);

            Log::info('Fonnte response', [
                'status' => $response->status(),
                'accepted' => $response->json('status') === true,
            ]);

            return $response->successful() && $response->json('status') === true;

        } catch (\Exception $e) {
            Log::error('Fonnte error: '.$e->getMessage());

            return false;
        }
    }

    private static function formatNomor($nomor)
    {
        $nomor = preg_replace('/[^0-9]/', '', $nomor);

        if (substr($nomor, 0, 1) === '0') {
            $nomor = '62'.substr($nomor, 1);
        }

        return $nomor;
    }
}
