<?php

// Router khusus proses pengujian; tidak diregistrasikan pada route aplikasi.
use Illuminate\Http\Request;

$app = require __DIR__.'/bootstrap.php';
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path === '/__e2e/health') {
    header('Content-Type: application/json');
    echo json_encode(['environment' => 'testing', 'isolated_database' => true, 'whatsapp' => false]);

    return;
}
if (str_starts_with($path, '/storage/')) {
    $root = realpath(config('filesystems.disks.public.root'));
    $file = $root ? realpath($root.'/'.substr($path, 9)) : false;
    if ($file && str_starts_with($file, $root.DIRECTORY_SEPARATOR) && is_file($file)) {
        header('Content-Type: '.mime_content_type($file));
        readfile($file);
    } else {
        http_response_code(404);
    }

    return;
}
$app->handleRequest(Request::capture());
