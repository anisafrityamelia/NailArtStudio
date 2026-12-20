<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TransaksiMidtrans extends Model
{
    protected $table = 'transaksi_midtrans';

    protected $primaryKey = 'id_transaksi_midtrans';

    protected $fillable = [
        'id_pembayaran',
        'midtrans_order_id',
        'transaction_id',
        'gross_amount',
        'currency',
        'is_production',
        'snap_token',
        'redirect_url',
        'payment_type',
        'transaction_status',
        'fraud_status',
        'paid_at',
        'expires_at',
        'snap_expires_at',
        'last_synced_at',
    ];

    // Akses checkout hanya akan dikirim melalui endpoint pembayaran yang memeriksa pemilik pesanan.
    protected $hidden = ['snap_token', 'redirect_url'];

    protected function casts(): array
    {
        return [
            'gross_amount' => 'integer',
            'is_production' => 'boolean',
            'paid_at' => 'datetime',
            'expires_at' => 'datetime',
            'snap_expires_at' => 'datetime',
            'last_synced_at' => 'datetime',
        ];
    }

    public function pembayaran(): BelongsTo
    {
        return $this->belongsTo(Pembayaran::class, 'id_pembayaran', 'id_pembayaran');
    }
}
