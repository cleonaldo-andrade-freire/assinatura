# Configura ESTE PC como "PC de casa": o agente passa a buscar no sistema os
# pedidos de assinatura feitos pelo iPhone (conexao de saida, sem tunel e sem
# abrir porta no roteador). Ver agent/REMOTE_SIGNING.md.
#
# Pre-requisito: o agente ja instalado (Instalar.bat) e o Certisign Desktop
# instalado e logado neste usuario do Windows.
#
# Uso (PowerShell, sem precisar de administrador):
#   powershell -ExecutionPolicy Bypass -File setup-pc-casa.ps1 -AppUrl https://app.erodontologia.com.br
# Opcional: -Secret <valor ja cadastrado na Vercel>  -Thumbprint <certificado especifico>

param(
    [Parameter(Mandatory = $true)][string]$AppUrl,
    [string]$Secret,
    [string]$Thumbprint
)

$ErrorActionPreference = "Stop"
$installDir = Join-Path $env:LOCALAPPDATA "AssinaturaDigitalAgent"
$exePath = Join-Path $installDir "Agent.exe"
$settingsPath = Join-Path $installDir "appsettings.json"
$secretVar = "ASSINATURA_REMOTE_SIGNING_SECRET"

Write-Host "=== Configurar PC de casa (assinatura pelo iPhone) ===" -ForegroundColor Cyan

if (-not (Test-Path $exePath)) {
    Write-Host "ERRO: agente nao encontrado em $installDir. Rode o Instalar.bat antes." -ForegroundColor Red
    exit 1
}
if ($AppUrl -notmatch '^https://') {
    Write-Host "ERRO: use a URL https do sistema (ex.: https://app.erodontologia.com.br)." -ForegroundColor Red
    exit 1
}

# 1. Segredo compartilhado (HMAC). Fica numa variavel de ambiente do usuario,
#    fora do codigo e fora do appsettings.json.
$generated = $false
if (-not $Secret) {
    $bytes = New-Object byte[] 36
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $Secret = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
    $generated = $true
}
if ($Secret.Length -lt 32) {
    Write-Host "ERRO: o segredo precisa ter pelo menos 32 caracteres." -ForegroundColor Red
    exit 1
}
[Environment]::SetEnvironmentVariable($secretVar, $Secret, "User")
Write-Host "Segredo gravado na variavel de ambiente do usuario ($secretVar)."

# 2. Liga o modo remoto no appsettings.json, preservando o resto.
$settings = [ordered]@{}
if (Test-Path $settingsPath) {
    $existing = Get-Content $settingsPath -Raw | ConvertFrom-Json
    foreach ($p in $existing.PSObject.Properties) { $settings[$p.Name] = $p.Value }
}
$settings["REMOTE_SIGNING_ENABLED"] = "true"
$settings["REMOTE_SIGNING_URL"] = $AppUrl.TrimEnd('/')
if ($Thumbprint) { $settings["REMOTE_SIGNING_THUMBPRINT"] = $Thumbprint }
$settings | ConvertTo-Json | Set-Content -Path $settingsPath -Encoding UTF8
Write-Host "Modo PC de casa ligado em $settingsPath."

# 3. Energia: nunca suspender nem hibernar na tomada (a tela pode desligar).
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /change monitor-timeout-ac 15
Write-Host "Energia: suspensao e hibernacao desligadas na tomada; tela desliga em 15 min."

# 4. Watchdog: a cada 5 min confere se o agente responde e reinicia se precisar.
$watchdogSrc = Join-Path $PSScriptRoot "watchdog.ps1"
$watchdogDst = Join-Path $installDir "watchdog.ps1"
Copy-Item $watchdogSrc $watchdogDst -Force
$action = New-ScheduledTaskAction -Execute "conhost.exe" `
    -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$watchdogDst`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive
$taskSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "AssinaturaDigitalAgent-Watchdog" -Action $action -Trigger $trigger `
    -Principal $principal -Settings $taskSettings -Force | Out-Null
Write-Host "Watchdog agendado (tarefa 'AssinaturaDigitalAgent-Watchdog', a cada 5 min)."

# 4b. Certisign Desktop (desktopID) abrindo junto com o Windows -- sem ele o
#     certificado em nuvem nao aparece e a assinatura pelo iPhone para.
$desktopId = Join-Path $env:ProgramFiles "Certisign\desktopID\desktopID.exe"
if (Test-Path $desktopId) {
    $startup = [Environment]::GetFolderPath("Startup")
    $shell = New-Object -ComObject WScript.Shell
    $lnk = $shell.CreateShortcut((Join-Path $startup "Certisign desktopID.lnk"))
    $lnk.TargetPath = $desktopId
    $lnk.WorkingDirectory = Split-Path $desktopId
    $lnk.Save()
    Write-Host "Certisign Desktop (desktopID) vai abrir junto com o Windows."
} else {
    Write-Host "AVISO: Certisign Desktop (desktopID) nao encontrado em $desktopId." -ForegroundColor Yellow
}

# 5. Reinicia o agente pra ler a configuracao nova.
#    Nunca elevado: rodando como Administrador, o agente subiria com privilegio
#    alto e o Windows bloquearia o preenchimento da janela de PIN. Quando este
#    script roda elevado, o agente e aberto pelo explorer (privilegio normal).
Get-Process -Name "Agent" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if ($isAdmin) {
    Start-Process -FilePath "explorer.exe" -ArgumentList "`"$exePath`""
} else {
    Start-Process -FilePath $exePath -WorkingDirectory $installDir
}
Write-Host "Agente reiniciado."

Write-Host ""
if ($generated) {
    Write-Host "=== IMPORTANTE: cadastre na Vercel (Settings > Environment Variables) ===" -ForegroundColor Yellow
    Write-Host "REMOTE_SIGNING_SECRET = $Secret" -ForegroundColor Yellow
    Write-Host "REMOTE_SIGNING_CLINIC_ID = <id da clinica>" -ForegroundColor Yellow
    Write-Host "Depois faca um Redeploy. Nao mande esse segredo por WhatsApp/e-mail." -ForegroundColor Yellow
}
Write-Host ""
Write-Host "Login automatico do Windows (opcional): veja a secao 'Disponibilidade do PC'"
Write-Host "em agent/REMOTE_SIGNING.md antes de ligar -- tem riscos."
Write-Host ""
Write-Host "FALTA 1 PASSO: clique no icone do agente na bandeja > 'Configurar PIN do certificado'" -ForegroundColor Yellow
Write-Host "e digite o PIN do certificado em nuvem (fica criptografado so neste PC)." -ForegroundColor Yellow
Write-Host "Pronto. Em ate 1 minuto o menu do icone na bandeja mostra 'PC de casa: online'." -ForegroundColor Green
