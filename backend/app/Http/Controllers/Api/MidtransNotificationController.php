<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PembayaranMidtransService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\HttpException;

class MidtransNotificationController extends Controller
{
    public function __invoke(Request $request, PembayaranMidtransService $service): JsonResponse
    {
        if (! $request->isJson()) {
            return response()->json(['message' => 'Notifikasi harus berupa JSON.'], 415);
        }
        $validator = Validator::make($request->json()->all(), [
            'order_id' => ['required', 'string', 'max:50'],
            'status_code' => ['required', 'regex:/\A[0-9]{3}\z/'],
            'gross_amount' => ['required', 'regex:/\A[0-9]+(?:\.[0-9]{1,2})?\z/'],
            'signature_key' => ['required', 'string', 'regex:/\A[a-fA-F0-9]{128}\z/'],
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Data notifikasi tidak valid.', 'errors' => $validator->errors()], 422);
        }
        $input = $validator->validated();

        $secret = (string) config('midtrans.signature_secret_key');
        if ($secret === '') {
            return response()->json(['message' => 'Konfigurasi webhook belum tersedia.'], 503);
        }
        $expected = hash('sha512', $input['order_id'].$input['status_code'].$input['gross_amount'].$secret);
        if (! hash_equals($expected, strtolower($input['signature_key']))) {
            Log::warning('midtrans.notification.rejected', ['order_id' => $input['order_id'], 'reason' => 'signature']);

            return response()->json(['message' => 'Tanda tangan notifikasi tidak valid.'], 401);
        }

        try {
            $service->notification($input['order_id']);
        } catch (HttpException $exception) {
            // Status gagal diverifikasi harus dapat dicoba kembali oleh pengirim.
            if ($exception->getStatusCode() >= 500) {
                Log::warning('midtrans.notification.retry', ['order_id' => $input['order_id']]);

                return response()->json(['message' => 'Status belum dapat diverifikasi. Silakan kirim ulang notifikasi.'], 503);
            }
            throw $exception;
        }

        // Jangan mengembalikan token Snap atau data pelanggan di endpoint publik.
        Log::info('midtrans.notification.received', ['order_id' => $input['order_id']]);

        return response()->json(['message' => 'Notifikasi diterima.']);
    }
}
