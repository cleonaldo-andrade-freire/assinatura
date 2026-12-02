using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace Agent.Services;

/// <summary>
/// A janela "Solicitação de PIN" do Certisign Desktop (PIN + e-Token) é um
/// diálogo Win32 padrão (#32770) criado DENTRO do processo do agente — o
/// provedor de chave da Certisign é carregado no Agent.exe quando o SignHash
/// roda. Controles (inspecionados em 2026-12-02): Edit 1002 = PIN,
/// Edit 1003 = e-Token, Button 1 = OK, Button 2 = Cancelar, Static 1004 =
/// mensagem. Só janelas do PRÓPRIO processo são tocadas.
///
/// Mensagens diretas à janela (WM_SETTEXT/WM_COMMAND), não teclado simulado —
/// funcionam com a tela bloqueada e sem foco.
/// </summary>
public static class PinDialog
{
    private const int IdPin = 1002;
    private const int IdToken = 1003;
    private const int IdMessage = 1004;
    private const int IdOk = 1;
    private const int IdCancel = 2;
    private const uint WM_SETTEXT = 0x000C;
    private const uint WM_COMMAND = 0x0111;

    private delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder s, int n);
    [DllImport("user32.dll")] private static extern IntPtr GetDlgItem(IntPtr hwnd, int id);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr SendMessage(IntPtr hwnd, uint msg, IntPtr w, string l);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);

    /// <summary>Diálogo de PIN aberto neste processo, ou IntPtr.Zero.</summary>
    public static IntPtr Find()
    {
        var myPid = (uint)Environment.ProcessId;
        var found = IntPtr.Zero;
        EnumWindows((h, _) =>
        {
            GetWindowThreadProcessId(h, out var pid);
            if (pid != myPid || !IsWindowVisible(h)) return true;
            var cls = new StringBuilder(64);
            GetClassName(h, cls, cls.Capacity);
            if (cls.ToString() == "#32770" && GetDlgItem(h, IdPin) != IntPtr.Zero && GetDlgItem(h, IdToken) != IntPtr.Zero)
            {
                found = h;
                return false;
            }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    /// <summary>Preenche PIN + e-Token e confirma (OK). Assíncrono: não espera a Certisign responder.</summary>
    public static void Submit(IntPtr dialog, string pin, string token)
    {
        SendMessage(GetDlgItem(dialog, IdPin), WM_SETTEXT, IntPtr.Zero, pin);
        SendMessage(GetDlgItem(dialog, IdToken), WM_SETTEXT, IntPtr.Zero, token);
        PostMessage(dialog, WM_COMMAND, (IntPtr)IdOk, GetDlgItem(dialog, IdOk));
    }

    public static void Cancel(IntPtr dialog) =>
        PostMessage(dialog, WM_COMMAND, (IntPtr)IdCancel, GetDlgItem(dialog, IdCancel));

    /// <summary>Texto de aviso do diálogo (ex.: código inválido), se houver.</summary>
    public static string Message(IntPtr dialog)
    {
        var s = new StringBuilder(512);
        GetWindowText(GetDlgItem(dialog, IdMessage), s, s.Capacity);
        return s.ToString().Trim();
    }
}

/// <summary>
/// PIN do certificado guardado SÓ neste PC, criptografado pelo Windows (DPAPI,
/// preso ao usuário logado). Configurado pela bandeja; nunca sai da máquina.
/// </summary>
public static class PinStore
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("AssinaturaDigitalAgent/pin/v1");
    private static string PathName => System.IO.Path.Combine(AppContext.BaseDirectory, "pin.dat");

    public static bool IsConfigured => File.Exists(PathName);

    public static void Save(string pin) =>
        File.WriteAllBytes(PathName, ProtectedData.Protect(Encoding.UTF8.GetBytes(pin), Entropy, DataProtectionScope.CurrentUser));

    public static void Clear()
    {
        if (File.Exists(PathName)) File.Delete(PathName);
    }

    public static string? Load()
    {
        try
        {
            return File.Exists(PathName)
                ? Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(PathName), Entropy, DataProtectionScope.CurrentUser))
                : null;
        }
        catch
        {
            return null;
        }
    }
}
