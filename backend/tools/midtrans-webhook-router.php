<?php

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;

// Relay lokal untuk tunnel pengujian. Hanya webhook yang dapat diakses publik.
ini_set('display_errors', '0');
header('X-NailArtStudio-Webhook-Relay: 1');
header('Content-Type: application/json');

if (parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) !== '/api/midtrans/notification') {
    http_response_code(404);
    echo json_encode(['message' => 'Not found.']);

    return;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    echo json_encode(['message' => 'Method not allowed.']);

    return;
}

try {
    require dirname(__DIR__).'/vendor/autoload.php';
    $app = require dirname(__DIR__).'/bootstrap/app.php';
    $kernel = $app->make(Kernel::class);
    $kernel->bootstrap();
    config(['app.debug' => false]);
    $request = Request::capture();
    $response = $kernel->handle($request);
    $response->send();
    $kernel->terminate($request, $response);
} catch (Throwable $exception) {
    error_log('Webhook relay gagal. '.get_class($exception));
    http_response_code(503);
    echo json_encode(['message' => 'Webhook sementara tidak tersedia.']);
}
