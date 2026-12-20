<?php

namespace App\Services;

use InvalidArgumentException;
use Midtrans\Config;
use Midtrans\Snap;
use Midtrans\Transaction;
use RuntimeException;

class MidtransService
{
    /** Membuat transaksi DP. Order ID harus berasal dari backend. */
    public function createDpTransaction(string $orderId, array $customerDetails): object
    {
        if (trim($orderId) === '') {
            throw new InvalidArgumentException('Order ID pembayaran wajib diisi.');
        }

        $this->configure();

        return $this->sendSnapTransaction([
            'transaction_details' => [
                'order_id' => $orderId,
                'gross_amount' => (int) config('midtrans.dp_amount'),
            ],
            'expiry' => [
                'start_time' => now('Asia/Jakarta')->format('Y-m-d H:i:s O'),
                'unit' => 'minutes',
                'duration' => (int) config('midtrans.snap_expiry_minutes', 10),
            ],
            'page_expiry' => [
                'unit' => 'minutes',
                'duration' => (int) config('midtrans.snap_expiry_minutes', 10),
            ],
            'item_details' => [[
                'id' => 'dp-booking',
                'price' => (int) config('midtrans.dp_amount'),
                'quantity' => 1,
                'name' => 'DP Booking Nail Art Studio',
            ]],
            'customer_details' => array_intersect_key($customerDetails, array_flip([
                'first_name', 'last_name', 'email', 'phone',
            ])),
        ]);
    }

    public function getTransactionStatus(string $orderId): object
    {
        if (trim($orderId) === '') {
            throw new InvalidArgumentException('Order ID pembayaran wajib diisi.');
        }

        $this->configure();
        Config::$curlOptions[CURLOPT_CONNECTTIMEOUT] = 5;
        Config::$curlOptions[CURLOPT_TIMEOUT] = 10;

        return Transaction::status($orderId);
    }

    protected function sendSnapTransaction(array $parameters): object
    {
        return Snap::createTransaction($parameters);
    }

    private function configure(): void
    {
        $serverKey = (string) config('midtrans.server_key');

        if (trim($serverKey) === '') {
            throw new RuntimeException('MIDTRANS_SERVER_KEY belum diisi di konfigurasi backend.');
        }

        Config::$serverKey = $serverKey;
        Config::$isProduction = (bool) config('midtrans.is_production');
        Config::$isSanitized = true;
        Config::$is3ds = true;
        // URL opsional ini mengarahkan notifikasi transaksi baru ke relay HTTPS lokal.
        Config::$overrideNotifUrl = (string) config('midtrans.notification_url', '');
        // SDK 2.6.2 mengakses indeks HTTPHEADER ketika curlOptions terisi.
        Config::$curlOptions[CURLOPT_HTTPHEADER] = [];
        Config::$curlOptions[CURLOPT_CONNECTTIMEOUT] = 10;
        Config::$curlOptions[CURLOPT_TIMEOUT] = 25;
    }
}
