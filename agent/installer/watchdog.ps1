# Watchdog do agente no PC de casa -- roda a cada 5 min pela tarefa agendada
# "AssinaturaDigitalAgent-Watchdog" (criada pelo setup-pc-casa.ps1).
# Reinicia o agente se ele nao estiver rodando, nao responder no /v1/status,
# ou se o modo PC de casa estiver sem contato com o sistema ha mais de 6 min.

$installDir = Join-Path $env:LOCALAPPDATA "AssinaturaDigitalAgent"
$exePath = Join-Path $installDir "Agent.exe"
$logPath = Join-Path $installDir "watchdog.log"

function Write-WatchdogLog([string]$msg) {
    try {
        if ((Test-Path $logPath) -and ((Get-Item $logPath).Length -gt 500KB)) { Remove-Item $logPath -Force }
        Add-Content -Path $logPath -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $msg)
    } catch { }
}

function Restart-Agent([string]$reason) {
    Write-WatchdogLog "reiniciando: $reason"
    Get-Process -Name "Agent" -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Seconds 2
    Start-Process -FilePath $exePath -WorkingDirectory $installDir
}

if (-not (Test-Path $exePath)) { exit 0 }

# Certisign Desktop (desktopID): sem ele o certificado em nuvem some do
# Windows e a assinatura pelo iPhone para. Reabre se tiver sido fechado.
$desktopId = Join-Path $env:ProgramFiles "Certisign\desktopID\desktopID.exe"
if ((Test-Path $desktopId) -and -not (Get-Process -Name "desktopID" -ErrorAction SilentlyContinue)) {
    Write-WatchdogLog "reabrindo o Certisign Desktop (desktopID)"
    Start-Process -FilePath $desktopId
}

if (-not (Get-Process -Name "Agent" -ErrorAction SilentlyContinue)) {
    Restart-Agent "processo nao estava rodando"
    exit 0
}

try {
    $status = Invoke-RestMethod -Uri "http://127.0.0.1:52310/v1/status" -TimeoutSec 10
} catch {
    Restart-Agent "nao respondeu no /v1/status"
    exit 0
}

$remote = $status.remoteSigning
if ($remote -and $remote.lastContactUtc) {
    $last = [DateTime]::Parse($remote.lastContactUtc).ToUniversalTime()
    if (((Get-Date).ToUniversalTime() - $last).TotalMinutes -gt 6) {
        Restart-Agent "sem contato com o sistema desde $last UTC"
    }
}
