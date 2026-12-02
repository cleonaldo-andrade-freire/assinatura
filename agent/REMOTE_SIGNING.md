# Assinatura pelo iPhone via PC de casa

Solução **temporária** para assinar receituários e atestados (ICP-Brasil, PAdES) a partir do iPhone, usando o certificado A3 em nuvem da Certisign que já aparece no PC de casa pelo Certisign Desktop. No consultório nada muda: o notebook continua assinando pelo agente local, como sempre.

Se o PC de casa estiver desligado, o documento continua **pendente** e pode ser assinado depois no notebook do consultório. Uma falha ocasional não perde nada.

## Arquitetura

```
 iPhone (sistema da clínica)                 Vercel (backend)                  PC de casa
 ─────────────────────────                  ────────────────                  ──────────
 documento "pendente_assinatura"
 [Assinar pelo PC de casa] ──POST──▶ cria pedido (remote_sign_jobs)
                                                  ▲
                                                  │  a cada 10 s, conexão de SAÍDA (HTTPS + HMAC)
                                                  └──────────────────────── Agent.exe pergunta "tem pedido?"
                                     monta o PDF com o certificado
                                     e devolve só o HASH  ─────────────────▶ SignHash (código de sempre)
                                                                              via Certisign Desktop
 📱 push no app Certisign  ◀───────────────────────────────────────────────── aprovação no iPhone
                                     ◀── assinatura RSA ───────────────────── devolve a assinatura
                                     fecha o PAdES, salva o PDF
 polling a cada 2,5 s ◀── "assinado" ─┘
 [Compartilhar PDF] (menu do iOS: WhatsApp, e-mail, imprimir)
```

### Por que consulta de saída e não túnel

O backend roda na Vercel (serverless, plano Hobby). Com isso, as opções eram Cloudflare Tunnel ou o agente consultar o backend. Escolhemos a consulta porque:

- **Não há nada exposto:** o PC não aceita nenhuma conexão de entrada, não precisa abrir porta no roteador e não precisa de conta Cloudflare nem de `cloudflared`.
- **Reaproveita o fluxo de hash que já existe** (preparar → `SignHash` → `completeExternalSignature`). A lógica criptográfica do assinador **não foi alterada**.
- **O PC nunca recebe o PDF nem dados de paciente**, só o hash a assinar. Isso é melhor para a LGPD.
- **O custo cabe no Hobby:** 1 consulta a cada 10 s dá cerca de 260 mil chamadas por mês.

Contras:
- Até cerca de 10 s até o PC pegar o pedido. Isso é pouco perto do tempo de aprovação no app.
- O agente assina um hash que não consegue ler. O conteúdo é garantido pela autenticação HMAC com o backend, pela trilha de auditoria e pela aprovação humana no app Certisign. A mesma limitação já existe no fluxo local.

## Segurança

- **HMAC-SHA256 em toda chamada do agente:** a assinatura cobre o timestamp, um nonce, o método, o caminho e o SHA-256 do corpo. Requisições com mais de 2 min de diferença de relógio são recusadas, e um nonce repetido também (tabela `remote_signing_nonces`).
- **Nenhum endpoint de "assine qualquer coisa":** o agente só assina hashes de pedidos que ele mesmo buscou no backend autenticado. A API local `/v1/sign` continua aceitando só as origens liberadas no CORS, como antes.
- **Limites:** corpo de no máximo 64 KB; um pedido por vez (o loop do agente é sequencial); no máximo um pedido em andamento por documento (índice único).
- **Logs:** o servidor e o agente (`remote-signing.log`) registram só o jobId, o horário, o resultado e o hash. Nunca registram o conteúdo do documento nem dados de paciente.
- **Segredos fora do código:** na Vercel ficam em `REMOTE_SIGNING_SECRET` e `REMOTE_SIGNING_CLINIC_ID`; no PC, na variável de ambiente do usuário `ASSINATURA_REMOTE_SIGNING_SECRET`.
- **Auditoria:** a tabela `remote_sign_jobs` nunca é apagada pelo app. Ela guarda quem pediu (`requested_by`), o documento, o hash assinado, o SHA-256 do PDF final, os horários e o resultado.
- **Só a dona da clínica (owner)** pode pedir a assinatura remota.

## Instalação passo a passo

1. **Banco de dados:** no Supabase, abra o SQL Editor e rode `app/supabase/079_remote_signing.sql`.
2. **ID da clínica:** no SQL Editor, rode `select id, name from clinics;` e copie o `id` da clínica.
3. **PC de casa:**
   1. Instale e faça login no **Certisign Desktop** com o usuário do Windows que vai ficar logado.
   2. Gere o pacote novo do agente (`agent/pack.ps1`, versão 1.3.0), extraia e rode o `Instalar.bat`.
   3. Na pasta extraída, rode:
      ```powershell
      powershell -ExecutionPolicy Bypass -File setup-pc-casa.ps1 -AppUrl https://app.erodontologia.com.br
      ```
      O script gera o segredo e o mostra **uma vez** na tela, liga o modo PC de casa, ajusta a energia (sem suspender nem hibernar na tomada), agenda o watchdog e reinicia o agente.
4. **Vercel:** em Settings → Environment Variables (Production), cadastre:
   - `REMOTE_SIGNING_SECRET` = o segredo mostrado pelo script
   - `REMOTE_SIGNING_CLINIC_ID` = o id do passo 2

   Confirme também que `SIGNATURE_PROVIDER=local_agent` e faça um **Redeploy**.
5. **Conferência:** em até 1 min, o menu do ícone do agente na bandeja mostra "PC de casa: online, aguardando pedidos". No iPhone, um receituário pendente mostra "🟢 PC de casa online".

## Teste de ponta a ponta

1. No iPhone, emita um receituário. Ele sai como "pendente de assinatura".
2. Abra o receituário e toque em **Assinar pelo PC de casa**.
3. A tela mostra "Enviando para o PC de casa…" e, em até cerca de 10 s, "📱 Aprove a assinatura no app Certisign".
4. Aprove no app Certisign. A tela muda para "✓ Documento assinado digitalmente".
5. Toque em **Compartilhar PDF** e envie para você mesmo.
6. Valide o PDF em <https://validar.iti.gov.br>. A assinatura deve aparecer como válida (PAdES, ICP-Brasil).
7. Para testar os erros:
   - **Recusa:** recuse o push no app. Deve aparecer "Assinatura recusada" e o botão "Tentar novamente".
   - **Expiração:** ignore o push por 3 min. Deve aparecer "Tempo esgotado".
   - **PC offline:** feche o agente pela bandeja (Sair) e espere cerca de 1 min. A tela deve mostrar "⚠️ PC de casa offline"; tocar no botão mostra "Assinador offline". O watchdog reabre o agente em até 5 min.

## Diagnóstico

| Sintoma | Onde olhar | O que fazer |
|---|---|---|
| "PC de casa offline" | Menu da bandeja no PC; `watchdog.log` na pasta do agente | PC desligado, suspenso ou sem internet; agente fechado (o watchdog reabre em até 5 min) |
| Bandeja: "recusado pelo sistema: segredo ou relógio" | Variáveis da Vercel; relógio do Windows | O segredo da Vercel tem que ser idêntico ao do PC (rode o setup de novo com `-Secret <valor da Vercel>`). Sincronize o relógio em Configurações → Hora → Sincronizar agora |
| Bandeja: "sem certificado visível" | Certisign Desktop | O Certisign Desktop está deslogado ou fechado. Abra e faça login |
| "Configuração incompleta" na bandeja | `appsettings.json` e variável `ASSINATURA_REMOTE_SIGNING_SECRET` | Rode o `setup-pc-casa.ps1` de novo |
| Botão não aparece no iPhone | Variáveis da Vercel | Faltam `REMOTE_SIGNING_CLINIC_ID` ou `REMOTE_SIGNING_SECRET` (mínimo de 32 caracteres), ou falta o redeploy |
| "Não foi possível preparar o documento" | Logs da função na Vercel (`[remote-signing]`) | Mesmo erro que o assinador local daria. Tente assinar pelo notebook para comparar |
| Histórico de pedidos | Supabase: `select * from remote_sign_jobs order by created_at desc` | Tem o status, a mensagem de erro e os horários de cada pedido |

Para desligar o modo PC de casa sem desinstalar, ponha `"REMOTE_SIGNING_ENABLED": "false"` no `appsettings.json` e reinicie o agente.

## Disponibilidade do PC

- **Energia:** o setup desliga a suspensão e a hibernação na tomada. A tela continua desligando sozinha.
- **Login automático do Windows (opcional):** o Certisign Desktop e o agente só rodam com o usuário **logado**. Depois de uma queda de energia ou de uma atualização do Windows, o PC volta para a tela de login e a assinatura remota para até alguém entrar. Para ligar o login automático, use o **Autologon** da Microsoft Sysinternals (<https://learn.microsoft.com/sysinternals/downloads/autologon>), que guarda a senha criptografada.
  - **Risco:** qualquer pessoa com acesso físico ao PC entra no Windows e no Certisign Desktop logado. Mesmo assim, cada assinatura ainda exige a aprovação no iPhone. Só ligue se o PC ficar num lugar de confiança, e bloqueie a tela (Win+L) quando sair de perto. O bloqueio de tela **não** atrapalha a assinatura remota.
- **Religar após queda de energia:** se a BIOS permitir, ative "Restore on AC power loss = Power On".
- **Wake-on-LAN (opcional):** não é necessário, porque o PC fica ligado. Se você quiser desligá-lo à noite, dá para acordá-lo remotamente pelo app do roteador, se ele tiver essa função (procure "Wake on LAN" no app). Para isso, ative WoL na BIOS e em Gerenciador de Dispositivos → placa de rede → Gerenciamento de energia.

## Limitações conhecidas

- Depende de o PC de casa estar ligado, com internet, com o usuário logado e com o Certisign Desktop logado.
- Até cerca de 10 s para o PC pegar o pedido. O prazo é de 90 s para o PC pegar o pedido e de 3 min para a aprovação.
- Uma aprovação feita no app **depois** do prazo ainda é aproveitada, se chegar enquanto o agente espera. Se o agente já tiver desistido, ela é descartada e é preciso tocar em "Tentar novamente".
- Por enquanto vale só para **receituário e atestado**. Anamnese e evolução continuam só no PC.
- O status no iPhone é atualizado por polling, não por notificação push.
- A recusa no app Certisign é reconhecida pela mensagem de erro do Windows. Se o Certisign Desktop devolver uma mensagem diferente, a recusa aparece como "Não foi possível assinar". O efeito é o mesmo.

## Trocar no futuro por uma API de PSC

O backend já escolhe o provedor de assinatura em `app/src/lib/signature/index.ts` (`SIGNATURE_PROVIDER`: `certisign`, `psc`, `local_agent`). Com uma API de PSC (Certisign direto ou BRy), basta mudar o provedor e remover o painel "Assinar pelo PC de casa" (`RemoteSignPanel`). As telas de emissão não mudam.
