<?php

return [
    'merchant_id' => env('MIDTRANS_MERCHANT_ID', ''),
    'client_key' => env('MIDTRANS_CLIENT_KEY', ''),
    'server_key' => env('MIDTRANS_SERVER_KEY', ''),
    'signature_secret_key' => env('MIDTRANS_SIGNATURE_SECRET_KEY', ''),
    'notification_url' => env('MIDTRANS_NOTIFICATION_URL', ''),
    'is_production' => env('MIDTRANS_IS_PRODUCTION', false),
    'dp_amount' => 50000,
    'snap_expiry_minutes' => 10,
];
