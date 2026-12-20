<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

class PembayaranController extends Controller
{
    /** Endpoint lama memberi petunjuk pembayaran baru kepada klien lama. */
    public function store(): JsonResponse
    {
        return response()->json([
            'message' => 'Upload bukti transfer sudah dinonaktifkan. Gunakan pembayaran DP melalui Midtrans.',
        ], 410);
    }
}
