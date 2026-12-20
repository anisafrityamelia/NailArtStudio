param(
    [ValidateSet('start', 'stop', 'status')]
    [string]$Action = 'start',
    [ValidateRange(1024, 65535)]
    [int]$Port = 8001
)

$ErrorActionPreference = 'Stop'
$backendRoot = Split-Path -Parent $PSScriptRoot
$statePath = Join-Path $backendRoot 'storage/logs/midtrans-webhook-processes.json'
$envPath = Join-Path $backendRoot '.env'
$state = if (Test-Path -LiteralPath $statePath) { Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json } else { $null }

function Get-MidtransManagedProcess($record) {
    if ($null -eq $record) { return $null }
    $process = Get-Process -Id $record.Id -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.ToUniversalTime().ToString('o') -eq $record.StartedUtc) { return $process }
    return $null
}

if ($Action -eq 'status') {
    if ($null -eq $state) { Write-Output 'Webhook tunnel belum dijalankan.'; exit 0 }
    [pscustomobject]@{
        NotificationUrl = $state.NotificationUrl
        RelayRunning = [bool](Get-MidtransManagedProcess $state.Relay)
        TunnelRunning = [bool](Get-MidtransManagedProcess $state.Tunnel)
    }
    exit 0
}

if ($Action -eq 'stop') {
    if ($null -ne $state) {
        foreach ($record in @($state.Tunnel, $state.Relay)) {
            $managedProcess = Get-MidtransManagedProcess $record
            if ($managedProcess) { Stop-Process -Id $managedProcess.Id }
        }
        $envContent = [IO.File]::ReadAllText($envPath)
        $activeUrl = [regex]::Escape([string]$state.NotificationUrl)
        $envContent = [regex]::Replace($envContent, "(?m)^MIDTRANS_NOTIFICATION_URL=$activeUrl\r?$", 'MIDTRANS_NOTIFICATION_URL=')
        [IO.File]::WriteAllText($envPath, $envContent, [Text.UTF8Encoding]::new($false))
        Remove-Item -LiteralPath $statePath
        Push-Location $backendRoot
        try { & (Get-Command php -CommandType Application).Source artisan config:clear | Out-Null } finally { Pop-Location }
    }
    Write-Output 'Webhook tunnel dihentikan.'
    exit 0
}

if ($state -and (Get-MidtransManagedProcess $state.Relay) -and (Get-MidtransManagedProcess $state.Tunnel)) {
    Write-Output "Webhook tunnel sudah berjalan. $($state.NotificationUrl)"
    exit 0
}
if ($state -and ((Get-MidtransManagedProcess $state.Relay) -or (Get-MidtransManagedProcess $state.Tunnel))) {
    foreach ($record in @($state.Tunnel, $state.Relay)) {
        $managedProcess = Get-MidtransManagedProcess $record
        if ($managedProcess) { Stop-Process -Id $managedProcess.Id }
    }
}

$cloudflaredPath = Join-Path $backendRoot '.tools/cloudflared.exe'
if (!(Test-Path -LiteralPath $cloudflaredPath)) {
    $installedCloudflared = Get-Command cloudflared -CommandType Application -ErrorAction SilentlyContinue
    if (!$installedCloudflared) { throw 'cloudflared belum tersedia di PATH atau backend/.tools/cloudflared.exe.' }
    $cloudflaredPath = $installedCloudflared.Source
}
$phpPath = (Get-Command php -CommandType Application).Source
$routerPath = Join-Path $PSScriptRoot 'midtrans-webhook-router.php'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$relayOut = Join-Path $backendRoot "storage/logs/midtrans-relay-$stamp.out.log"
$relayErr = Join-Path $backendRoot "storage/logs/midtrans-relay-$stamp.err.log"
$tunnelOut = Join-Path $backendRoot "storage/logs/midtrans-tunnel-$stamp.out.log"
$tunnelErr = Join-Path $backendRoot "storage/logs/midtrans-tunnel-$stamp.err.log"
$relay = $null
$tunnel = $null
$envBefore = [IO.File]::ReadAllText($envPath)

try {
    $relay = Start-Process -FilePath $phpPath -ArgumentList @('-S', "127.0.0.1:$Port", "`"$routerPath`"") -WorkingDirectory $backendRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $relayOut -RedirectStandardError $relayErr
    Start-Sleep -Milliseconds 500
    if ($relay.HasExited) { throw "Relay gagal dijalankan pada port $Port. Periksa $relayErr" }
    $tunnel = Start-Process -FilePath $cloudflaredPath -ArgumentList @('tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', "http://127.0.0.1:$Port") -WorkingDirectory $backendRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $tunnelOut -RedirectStandardError $tunnelErr
    $publicUrl = $null
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline) {
        if ($tunnel.HasExited) { throw "Tunnel gagal dimulai. Periksa $tunnelErr" }
        if (Test-Path -LiteralPath $tunnelErr) {
            $log = [string](Get-Content -LiteralPath $tunnelErr -Raw)
            $match = [regex]::Match($log, 'https://[a-z0-9-]+\.trycloudflare\.com')
            if ($match.Success) { $publicUrl = $match.Value; break }
        }
        Start-Sleep -Milliseconds 500
    }
    if (!$publicUrl) { throw "URL tunnel belum tersedia. Periksa $tunnelErr" }
    $notificationUrl = "$publicUrl/api/midtrans/notification"
    $envContent = if ($envBefore -match '(?m)^MIDTRANS_NOTIFICATION_URL=') {
        [regex]::Replace($envBefore, '(?m)^MIDTRANS_NOTIFICATION_URL=.*$', "MIDTRANS_NOTIFICATION_URL=$notificationUrl")
    } else { $envBefore + "`nMIDTRANS_NOTIFICATION_URL=$notificationUrl`n" }
    [IO.File]::WriteAllText($envPath, $envContent, [Text.UTF8Encoding]::new($false))
    Push-Location $backendRoot
    try { & $phpPath artisan config:clear | Out-Null } finally { Pop-Location }
    $state = [pscustomobject]@{
        NotificationUrl = $notificationUrl
        Relay = @{ Id = $relay.Id; StartedUtc = $relay.StartTime.ToUniversalTime().ToString('o') }
        Tunnel = @{ Id = $tunnel.Id; StartedUtc = $tunnel.StartTime.ToUniversalTime().ToString('o') }
    }
    [IO.File]::WriteAllText($statePath, ($state | ConvertTo-Json -Depth 4), [Text.UTF8Encoding]::new($false))
    Write-Output "Notification URL siap untuk checkout baru. $notificationUrl"
    Write-Output "Cek status dengan tools/midtrans-webhook.ps1 -Action status. Hentikan dengan -Action stop."
} catch {
    if ($tunnel -and !$tunnel.HasExited) { Stop-Process -Id $tunnel.Id }
    if ($relay -and !$relay.HasExited) { Stop-Process -Id $relay.Id }
    [IO.File]::WriteAllText($envPath, $envBefore, [Text.UTF8Encoding]::new($false))
    throw
}
