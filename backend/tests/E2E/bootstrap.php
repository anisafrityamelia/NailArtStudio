<?php

use Illuminate\Contracts\Console\Kernel;

require __DIR__.'/../../vendor/autoload.php';
$runDir = getenv('E2E_RUN_DIR');
$expectedRoot = realpath(__DIR__.'/../../storage/framework/testing');
$resolvedRunDir = $runDir ? realpath($runDir) : false;
if (getenv('APP_ENV') !== 'testing' || ! $expectedRoot || ! $resolvedRunDir
    || ! str_starts_with($resolvedRunDir, $expectedRoot.DIRECTORY_SEPARATOR.'browser-e2e-')) {
    throw new RuntimeException('E2E hanya boleh berjalan dengan direktori pengujian terpisah.');
}
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
config([
    'database.default' => 'sqlite',
    'database.connections.sqlite.database' => $resolvedRunDir.'/database.sqlite',
    'database.connections.sqlite.url' => null,
    'database.connections.sqlite.busy_timeout' => 10000,
    'filesystems.disks.public.root' => $resolvedRunDir.'/uploads',
    'filesystems.disks.public.url' => 'http://127.0.0.1:8010/storage',
    'cache.default' => 'array',
    'session.driver' => 'array',
    'services.fonnte.token' => null,
    'midtrans.is_production' => false,
    'midtrans.notification_url' => '',
    'logging.default' => 'single',
    'logging.channels.single.path' => $resolvedRunDir.'/laravel.log',
]);
if (! str_starts_with((string) config('midtrans.server_key'), 'SB-')) {
    throw new RuntimeException('E2E membutuhkan Server Key Midtrans Sandbox (SB-).');
}

return $app;
