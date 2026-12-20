<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PembayaranMidtransService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PembayaranMidtransController extends Controller
{
    public function snap(Request $request, PembayaranMidtransService $service): JsonResponse
    {
        $input = $request->validate(['id_pesanan' => ['required', 'integer', 'min:1']]);

        return response()->json([
            'message' => 'Checkout DP tersedia.',
            'data' => $service->checkout((int) $input['id_pesanan'], $request->user()),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function status(Request $request, int $id, PembayaranMidtransService $service): JsonResponse
    {
        return response()->json([
            'message' => 'Status pembayaran berhasil diperiksa.',
            'data' => $service->status($id, $request->user()),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function retry(Request $request, int $id, PembayaranMidtransService $service): JsonResponse
    {
        return response()->json([
            'message' => 'Permintaan pembayaran ulang diproses.',
            'data' => $service->checkout($id, $request->user(), true),
        ])->header('Cache-Control', 'no-store, private');
    }
}
