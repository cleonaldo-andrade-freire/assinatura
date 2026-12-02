using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace Agent.Services;

/// <summary>
/// Modo "PC de casa" (assinatura disparada pelo iPhone). Só liga com
/// REMOTE_SIGNING_ENABLED=true no appsettings.json — o notebook do consultório
/// não usa isso e continua só com o /v1/sign local.
///
/// Conexão SÓ de saída: a cada ~10 s o agente pergunta ao sistema (HTTPS) se
/// há pedido de assinatura. Nenhuma porta aberta, nenhum túnel. Cada chamada
/// leva HMAC-SHA256 (timestamp + nonce + método + caminho + hash do corpo) com
/// o segredo da variável de ambiente ASSINATURA_REMOTE_SIGNING_SECRET — mesmo
/// formato de app/src/lib/remoteSigning/hmac.ts.
///
/// O agente nunca recebe o PDF nem dado de paciente: só o hash a assinar. A
/// assinatura usa exatamente o mesmo SignHash do fluxo local (lógica
/// criptográfica intocada). Um pedido por vez — o loop é sequencial.
/// </summary>
public sealed class RemoteSigningWorker
{
    public const string SecretEnvVar = "ASSINATURA_REMOTE_SIGNING_SECRET";
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan ApprovalTimeout = TimeSpan.FromMinutes(3);

    private readonly ICertificateProvider _provider;
    private readonly string _baseUrl;
    private readonly string _secret;
    private readonly string? _thumbprint;
    private readonly string _version;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(70) };
    private string? _lastError;

    // Lidos pela bandeja (menu) e pelo /v1/status.
    public static bool Enabled { get; private set; }
    public static DateTime? LastContactUtc { get; private set; }
    public static string LastStatus { get; private set; } = "iniciando";

    private RemoteSigningWorker(ICertificateProvider provider, string baseUrl, string secret, string? thumbprint, string version)
    {
        _provider = provider;
        _baseUrl = baseUrl.TrimEnd('/');
        _secret = secret;
        _thumbprint = string.IsNullOrWhiteSpace(thumbprint) ? null : thumbprint.Replace(" ", "").ToUpperInvariant();
        _version = version;
    }

    /// <summary>Cria o worker se o modo PC de casa estiver configurado; senão null.</summary>
    public static RemoteSigningWorker? TryCreate(IConfiguration config, ICertificateProvider provider, string version)
    {
        if (!string.Equals(config["REMOTE_SIGNING_ENABLED"], "true", StringComparison.OrdinalIgnoreCase)) return null;
        var url = config["REMOTE_SIGNING_URL"];
        var secret = Environment.GetEnvironmentVariable(SecretEnvVar, EnvironmentVariableTarget.User)
                     ?? Environment.GetEnvironmentVariable(SecretEnvVar);
        if (string.IsNullOrWhiteSpace(url) || string.IsNullOrWhiteSpace(secret))
        {
            Enabled = true;
            LastStatus = "configuração incompleta (URL ou segredo ausente)";
            AuditLog.Write("config", "erro: REMOTE_SIGNING_URL ou segredo ausente");
            return null;
        }
        Enabled = true;
        return new RemoteSigningWorker(provider, url, secret.Trim(), config["REMOTE_SIGNING_THUMBPRINT"], version);
    }

    public void Start(CancellationToken ct) => _ = Task.Run(() => RunAsync(ct), ct);

    private async Task RunAsync(CancellationToken ct)
    {
        AuditLog.Write("worker", "iniciado");
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await PollOnceAsync(ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                LastStatus = $"sem contato com o sistema ({ex.GetType().Name})";
            }
            try { await Task.Delay(PollInterval, ct); } catch (TaskCanceledException) { }
        }
    }

    private async Task PollOnceAsync(CancellationToken ct)
    {
        var cert = PickCertificate();
        var payload = new Dictionary<string, object?>
        {
            ["agentVersion"] = _version,
            ["certChainPem"] = cert == null ? "" : ToPem(cert.CertificateChainBase64),
            ["certHolder"] = cert?.HolderName ?? "",
            ["certNotAfter"] = cert?.NotAfter.ToString("O"),
            ["lastError"] = cert == null
                ? "Nenhum certificado ICP-Brasil visível — Certisign Desktop deslogado?"
                : !PinStore.IsConfigured
                    ? "PIN do certificado não configurado no PC de casa (ícone na bandeja → Configurar PIN)."
                    : _lastError,
        };

        using var doc = await SendAsync("/api/remote-signing/agent/poll", payload, ct);
        LastContactUtc = DateTime.UtcNow;
        LastStatus = cert == null
            ? "online, mas sem certificado visível (abra o Certisign Desktop)"
            : !PinStore.IsConfigured
                ? "online, mas falta configurar o PIN"
                : "online, aguardando pedidos";

        if (cert == null) return;
        if (!doc.RootElement.TryGetProperty("job", out var job) || job.ValueKind != JsonValueKind.Object) return;

        var jobId = job.GetProperty("jobId").GetString()!;
        var hash = job.GetProperty("hashToSignBase64").GetString()!;
        await ProcessJobAsync(jobId, hash, cert.Thumbprint, ct);
    }

    private async Task ProcessJobAsync(string jobId, string hashBase64, string thumbprint, CancellationToken ct)
    {
        LastStatus = "assinando: aguardando o código e-Token do iPhone";
        AuditLog.Write(jobId, $"recebido; hash={hashBase64}");

        Dictionary<string, object?>? result = null;
        // SignHash bloqueia enquanto o Certisign Desktop mostra a janela
        // "Solicitação de PIN" (PIN + e-Token). O agente preenche essa janela
        // com o PIN guardado neste PC (PinStore) e o código e-Token que a
        // dentista digita no iPhone (buscado no sistema enquanto a janela
        // está aberta).
        var signTask = Task.Run(() => _provider.SignHash(thumbprint, hashBase64, "SHA256", "PKCS1"));
        var deadline = DateTime.UtcNow + ApprovalTimeout;
        DateTime? submittedAt = null;
        var weCancelled = false;

        while (!signTask.IsCompleted && DateTime.UtcNow < deadline && !ct.IsCancellationRequested)
        {
            await Task.WhenAny(signTask, Task.Delay(1500, ct));
            if (signTask.IsCompleted) break;

            var dialog = PinDialog.Find();
            if (dialog == IntPtr.Zero) continue; // janela ainda não abriu, ou Certisign validando o código

            var pin = PinStore.Load();
            if (pin == null)
            {
                await ReportCodeStateAsync(jobId, "no_pin", "", ct);
                PinDialog.Cancel(dialog);
                weCancelled = true;
                result = new()
                {
                    ["errorKind"] = "erro",
                    ["errorMessage"] = "PIN do certificado não configurado no PC de casa (ícone na bandeja → Configurar PIN).",
                };
                break;
            }

            if (submittedAt is { } at)
            {
                // Janela continua (ou voltou) depois de enviar o código: a
                // Certisign não aceitou — pede um código novo no iPhone.
                if (DateTime.UtcNow - at < TimeSpan.FromSeconds(4)) continue;
                submittedAt = null;
                AuditLog.Write(jobId, "código e-Token não aceito");
                await ReportCodeStateAsync(jobId, "code_rejected", PinDialog.Message(dialog), ct);
                continue;
            }

            var code = await ReportCodeStateAsync(jobId, "waiting_code", "", ct);
            if (code != null)
            {
                PinDialog.Submit(dialog, pin, code);
                submittedAt = DateTime.UtcNow;
                AuditLog.Write(jobId, "PIN e código e-Token enviados à janela da Certisign");
            }
        }

        if (result == null && !signTask.IsCompleted)
        {
            // Prazo esgotado: fecha a janela pra destravar o SignHash.
            var dialog = PinDialog.Find();
            if (dialog != IntPtr.Zero)
            {
                PinDialog.Cancel(dialog);
                weCancelled = true;
            }
            result = new() { ["errorKind"] = "expirado", ["errorMessage"] = "O código e-Token não chegou em 3 minutos." };
        }
        else if (result == null && signTask.IsFaulted)
        {
            var msg = signTask.Exception?.GetBaseException().Message ?? "erro desconhecido";
            var refused = !weCancelled && (msg.Contains("cancel", StringComparison.OrdinalIgnoreCase)
                          || msg.Contains("recus", StringComparison.OrdinalIgnoreCase)
                          || msg.Contains("denied", StringComparison.OrdinalIgnoreCase)
                          || msg.Contains("negad", StringComparison.OrdinalIgnoreCase));
            result = new() { ["errorKind"] = refused ? "recusado" : "erro", ["errorMessage"] = msg };
        }
        else if (result == null)
        {
            result = new() { ["signatureBase64"] = signTask.Result };
        }

        var outcome = result.ContainsKey("signatureBase64") ? "assinado" : (string)result["errorKind"]!;
        _lastError = outcome == "assinado" ? null : $"{outcome}: {result["errorMessage"]}";

        // Entrega o resultado, com algumas tentativas se a internet oscilar.
        for (var attempt = 1; attempt <= 4; attempt++)
        {
            try
            {
                using var _ = await SendAsync($"/api/remote-signing/agent/jobs/{jobId}/complete", result, ct);
                AuditLog.Write(jobId, $"resultado={outcome}");
                LastStatus = $"último pedido: {outcome} às {DateTime.Now:HH:mm}";
                return;
            }
            catch (Exception ex) when (attempt < 4 && !ct.IsCancellationRequested)
            {
                AuditLog.Write(jobId, $"falha ao entregar resultado (tentativa {attempt}): {ex.GetType().Name}");
                await Task.Delay(TimeSpan.FromSeconds(5 * attempt), ct);
            }
        }
    }

    /// <summary>
    /// Avisa o sistema do estado da janela de PIN e devolve o código e-Token
    /// digitado no iPhone, se já houver (o sistema entrega uma vez só e apaga).
    /// </summary>
    private async Task<string?> ReportCodeStateAsync(string jobId, string state, string message, CancellationToken ct)
    {
        try
        {
            using var doc = await SendAsync(
                $"/api/remote-signing/agent/jobs/{jobId}/code",
                new Dictionary<string, object?> { ["state"] = state, ["message"] = message },
                ct);
            return doc.RootElement.TryGetProperty("otpCode", out var c) && c.ValueKind == JsonValueKind.String
                ? c.GetString()
                : null;
        }
        catch
        {
            return null; // oscilação de rede: tenta de novo no próximo ciclo
        }
    }

    private CertificateInfo? PickCertificate()
    {
        try
        {
            var certs = _provider.GetCertificates();
            if (_thumbprint != null) return certs.FirstOrDefault(c => c.Thumbprint.Equals(_thumbprint, StringComparison.OrdinalIgnoreCase));
            return certs.OrderByDescending(c => c.NotAfter).FirstOrDefault();
        }
        catch
        {
            return null;
        }
    }

    private async Task<JsonDocument> SendAsync(string path, object payload, CancellationToken ct)
    {
        var body = JsonSerializer.Serialize(payload);
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
        var nonce = Guid.NewGuid().ToString();
        var signature = Sign(timestamp, nonce, "POST", path, body);

        using var req = new HttpRequestMessage(HttpMethod.Post, _baseUrl + path)
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        };
        req.Headers.Add("X-Agent-Timestamp", timestamp);
        req.Headers.Add("X-Agent-Nonce", nonce);
        req.Headers.Add("X-Agent-Signature", signature);

        using var res = await _http.SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            if ((int)res.StatusCode == 401) LastStatus = "recusado pelo sistema: segredo ou relógio do PC incorretos";
            throw new HttpRequestException($"HTTP {(int)res.StatusCode}");
        }
        return JsonDocument.Parse(text);
    }

    public string Sign(string timestamp, string nonce, string method, string path, string body)
    {
        var bodyHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body))).ToLowerInvariant();
        var canonical = $"{timestamp}\n{nonce}\n{method.ToUpperInvariant()}\n{path}\n{bodyHash}";
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(_secret));
        return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(canonical))).ToLowerInvariant();
    }

    private static string ToPem(IEnumerable<string> chainBase64) =>
        string.Join("\n", chainBase64.Select(b64 =>
            "-----BEGIN CERTIFICATE-----\n" +
            string.Join("\n", Enumerable.Range(0, (b64.Length + 63) / 64).Select(i => b64.Substring(i * 64, Math.Min(64, b64.Length - i * 64)))) +
            "\n-----END CERTIFICATE-----"));
}

/// <summary>
/// Log local da assinatura remota: só jobId, horário, resultado e o hash —
/// nunca conteúdo de documento nem dado de paciente (o agente nem recebe isso).
/// </summary>
public static class AuditLog
{
    private static readonly object Gate = new();
    public static string PathName => System.IO.Path.Combine(AppContext.BaseDirectory, "remote-signing.log");

    public static void Write(string jobId, string message)
    {
        try
        {
            lock (Gate)
            {
                var info = new FileInfo(PathName);
                if (info.Exists && info.Length > 1_000_000)
                {
                    File.Move(PathName, PathName + ".old", overwrite: true);
                }
                File.AppendAllText(PathName, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} [{jobId}] {message}{Environment.NewLine}");
            }
        }
        catch
        {
            // Log nunca pode derrubar o agente.
        }
    }
}
