<?php

namespace Tests\Feature;

use App\Services\MidtransService;
use Midtrans\Config;
use Mockery;
use RuntimeException;
use Tests\TestCase;

class MidtransServiceTest extends TestCase
{
    public function test_dp_amount_is_set_by_backend_and_unexpected_customer_fields_are_removed(): void
    {
        config(['midtrans.server_key' => 'test-key', 'midtrans.is_production' => false]);
        $previousKey = Config::$serverKey;
        $previousProduction = Config::$isProduction;
        $previousCurlOptions = Config::$curlOptions;
        $previousNotificationUrl = Config::$overrideNotifUrl;
        config(['midtrans.notification_url' => 'https://example.test/api/midtrans/notification']);

        try {
            $service = Mockery::mock(MidtransService::class)->makePartial()->shouldAllowMockingProtectedMethods();
            $service->shouldReceive('sendSnapTransaction')->once()->withArgs(function (array $params) {
                $this->assertSame(50000, $params['transaction_details']['gross_amount']);
                $this->assertSame('DP-TEST-1', $params['transaction_details']['order_id']);
                $this->assertSame(50000, $params['item_details'][0]['price']);
                $this->assertSame(['first_name' => 'Pelanggan'], $params['customer_details']);
                $this->assertSame(10, $params['expiry']['duration']);
                $this->assertMatchesRegularExpression('/\+0700$/', $params['expiry']['start_time']);
                $this->assertSame('minutes', $params['expiry']['unit']);
                $this->assertSame(10, $params['page_expiry']['duration']);
                $this->assertSame('minutes', $params['page_expiry']['unit']);

                return true;
            })->andReturn((object) ['token' => 'test-token', 'redirect_url' => 'https://example.test/pay']);

            $result = $service->createDpTransaction('DP-TEST-1', ['first_name' => 'Pelanggan', 'gross_amount' => 1]);
            $this->assertSame('test-token', $result->token);
            $this->assertFalse(Config::$isProduction);
            $this->assertSame([], Config::$curlOptions[CURLOPT_HTTPHEADER]);
            $this->assertSame(25, Config::$curlOptions[CURLOPT_TIMEOUT]);
            $this->assertSame('https://example.test/api/midtrans/notification', Config::$overrideNotifUrl);
        } finally {
            Config::$serverKey = $previousKey;
            Config::$isProduction = $previousProduction;
            Config::$curlOptions = $previousCurlOptions;
            Config::$overrideNotifUrl = $previousNotificationUrl;
        }
    }

    public function test_missing_server_key_stops_transaction_before_network_request(): void
    {
        config(['midtrans.server_key' => '']);
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('MIDTRANS_SERVER_KEY belum diisi');
        app(MidtransService::class)->createDpTransaction('DP-TEST-2', []);
    }
}
