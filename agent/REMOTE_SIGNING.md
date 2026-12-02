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
                                                                              → abre a janela "Solicitação
                                                                                de PIN" (PIN + e-Token)
 🔑 "Digite o código e-Token" ◀── needs_code ◀────────────────────────────── agente avisa: janela aberta
 cola o código do app ──POST──▶ guarda o código ──── entrega 1 vez ────────▶ preenche PIN (guardado no PC)
                                                                              + e-Token e clica OK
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
- O agente assina um hash que não consegue ler. O conteúdo é garantido pela autenticação HMAC com o backend, pela trilha de auditoria e pelo código e-Token que a dentista digita a cada assinatura. A mesma limitação já existe no fluxo local.

### Por que o iPhone pede um código

O Certisign Desktop **não manda push**. A cada assinatura ele abre no PC a janela "Solicitação de PIN", que pede o PIN e o código **e-Token** (a aba e-Token do app Certisign). O agente preenche essa janela sozinho:

- **PIN:** fica guardado **só no PC de casa**, criptografado pelo Windows (DPAPI, preso ao usuário logado, em `pin.dat`). É configurado pela bandeja e nunca passa pela internet.
- **Código e-Token:** a dentista cola no iPhone. O sistema guarda o código só até o agente buscá-lo, entrega uma única vez e apaga. Ele nunca vai para log. Por ser de uso único e expirar em segundos, não serve para nada depois.

A janela é um diálogo padrão do Windows criado **dentro do processo do agente**, porque o provedor de chave da Certisign é carregado no `Agent.exe`. Os campos foram inspecionados em 2026-12-02: PIN = 1002, e-Token = 1003, OK = 1, Cancelar = 2, mensagem = 1004. O agente usa mensagens diretas à janela, e não teclado simulado, então funciona sem foco e com a tela bloqueada. Ele só toca em janelas do próprio processo.

**O agente não pode rodar como Administrador.** Se rodar elevado, o Windows (UIPI) bloqueia o preenchimento da janela. O `setup-pc-casa.ps1` sempre abre o agente com privilégio normal.

## Segurança

- **HMAC-SHA256 em toda chamada do agente:** a assinatura cobre o timestamp, um nonce, o método, o caminho e o SHA-256 do corpo. Requisições com mais de 2 min de diferença de relógio são recusadas, e um nonce repetido também (tabela `remote_signing_nonces`).
- **Nenhum endpoint de "assine qualquer coisa":** o agente só assina hashes de pedidos que ele mesmo buscou no backend autenticado. A API local `/v1/sign` continua aceitando só as origens liberadas no CORS, como antes.
- **Limites:** corpo de no máximo 64 KB; um pedido por vez (o loop do agente é sequencial); no máximo um pedido em andamento por documento (índice único).
- **Logs:** o servidor e o agente (`remote-signing.log`) registram só o jobId, o horário, o resultado e o hash. Nunca registram o conteúdo do documento nem dados de paciente.
- **Segredos fora do código:** na Vercel ficam em `REMOTE_SIGNING_SECRET` e `REMOTE_SIGNING_CLINIC_ID`; no PC, na variável de ambiente do usuário `ASSINATURA_REMOTE_SIGNING_SECRET`.
- **Auditoria:** a tabela `remote_sign_jobs` nunca é apagada pelo app. Ela guarda quem pediu (`requested_by`), o documento, o hash assinado, o SHA-256 do PDF final, os horários e o resultado.
- **Só a dona da clínica (owner)** pode pedir a assinatura remota.

## Instalação passo a passo

1. **Banco de dados:** no Supabase, abra o SQL Editor e rode `app/supabase/079_remote_signing.sql` e depois `080_remote_signing_etoken.sql` e `081_remote_signing_evolutions.sql`.
2. **ID da clínica:** no SQL Editor, rode `select id, name from clinics;` e copie o `id` da clínica.
3. **PC de casa:**
   1. Instale e faça login no **Certisign Desktop** com o usuário do Windows que vai ficar logado.
   2. Baixe o agente (Configurações → download, versão 1.3.1 ou mais nova), extraia e dê **dois cliques** no `Instalar.bat`. Não use "Executar como administrador".
   3. Na pasta extraída, abra um Prompt de Comando **comum** (não de administrador) e rode:
      ```powershell
      powershell -ExecutionPolicy Bypass -File setup-pc-casa.ps1 -AppUrl https://app.erodontologia.com.br
      ```
      O script gera o segredo e o mostra **uma vez** na tela, liga o modo PC de casa, ajusta a energia (sem suspender nem hibernar na tomada), agenda o watchdog e reinicia o agente.
   4. Clique no ícone do agente na bandeja → **Configurar PIN do certificado…** e digite o PIN do certificado em nuvem duas vezes.
4. **Vercel:** em Settings → Environment Variables (Production), cadastre:
   - `REMOTE_SIGNING_SECRET` = o segredo mostrado pelo script
   - `REMOTE_SIGNING_CLINIC_ID` = o id do passo 2

   Confirme também que `SIGNATURE_PROVIDER=local_agent` e faça um **Redeploy**.
5. **Conferência:** em até 1 min, o menu do ícone do agente na bandeja mostra "PC de casa: online, aguardando pedidos". No iPhone, um receituário pendente mostra "🟢 PC de casa online".

## Teste de ponta a ponta

1. No iPhone, emita um receituário. Ele sai como "pendente de assinatura".
2. Abra o receituário e toque em **Assinar pelo PC de casa**.
3. A tela mostra "Enviando para o PC de casa…" e, em até cerca de 15 s, "🔑 Digite o código e-Token".
4. Abra o app Certisign → aba **e-Token**, copie o código, volte ao sistema, toque em **Colar** (ou cole no campo) e depois em **Assinar**.
5. A tela mostra "✍️ Assinando…" e, em seguida, "✓ Documento assinado digitalmente".
6. Toque em **Compartilhar PDF** e envie para você mesmo.
7. Valide o PDF em <https://validar.iti.gov.br>. A assinatura deve aparecer como válida (PAdES, ICP-Brasil).
8. Para testar os erros:
   - **Código errado:** digite um código qualquer. Deve aparecer "Código não aceito pela Certisign…" com o campo liberado para um código novo. Se a Certisign encerrar a tentativa em vez de pedir de novo, aparece "Não foi possível assinar"; toque em "Tentar novamente".
   - **Expiração:** não digite o código por 3 min. Deve aparecer "Tempo esgotado".
   - **PC offline:** feche o agente pela bandeja (Sair) e espere cerca de 1 min. A tela deve mostrar "⚠️ PC de casa offline"; tocar no botão mostra "Assinador offline". O watchdog reabre o agente em até 5 min.

## Diagnóstico

| Sintoma | Onde olhar | O que fazer |
|---|---|---|
| "PC de casa offline" | Menu da bandeja no PC; `watchdog.log` na pasta do agente | PC desligado, suspenso ou sem internet; agente fechado (o watchdog reabre em até 5 min) |
| Bandeja: "recusado pelo sistema: segredo ou relógio" | Variáveis da Vercel; relógio do Windows | O segredo da Vercel tem que ser idêntico ao do PC (rode o setup de novo com `-Secret <valor da Vercel>`). Sincronize o relógio em Configurações → Hora → Sincronizar agora |
| Bandeja: "sem certificado visível" | Certisign Desktop | O Certisign Desktop está deslogado ou fechado. Abra e faça login |
| Bandeja/iPhone: "falta configurar o PIN" | Menu da bandeja | Bandeja → Configurar PIN do certificado… |
| O código nunca é pedido no iPhone e o pedido expira | `remote-signing.log` | O agente está rodando como Administrador (UIPI bloqueia a janela). Feche pela bandeja (Sair) e abra de novo pelo Menu Iniciar, sem "Executar como administrador" |
| A janela de PIN aparece no PC e fica parada | Idem | Mesma causa acima, ou o Certisign Desktop mudou a janela (atualização). Veja os campos com a inspeção descrita em "Por que o iPhone pede um código" |
| "Código não aceito" repetido | App Certisign | Use o código que está na tela na hora (ele muda em segundos). Se o PIN tiver mudado, configure de novo pela bandeja |
| "Configuração incompleta" na bandeja | `appsettings.json` e variável `ASSINATURA_REMOTE_SIGNING_SECRET` | Rode o `setup-pc-casa.ps1` de novo |
| Botão não aparece no iPhone | Variáveis da Vercel | Faltam `REMOTE_SIGNING_CLINIC_ID` ou `REMOTE_SIGNING_SECRET` (mínimo de 32 caracteres), ou falta o redeploy |
| "Não foi possível preparar o documento" | Logs da função na Vercel (`[remote-signing]`) | Mesmo erro que o assinador local daria. Tente assinar pelo notebook para comparar |
| Histórico de pedidos | Supabase: `select * from remote_sign_jobs order by created_at desc` | Tem o status, a mensagem de erro e os horários de cada pedido |

Para desligar o modo PC de casa sem desinstalar, ponha `"REMOTE_SIGNING_ENABLED": "false"` no `appsettings.json` e reinicie o agente.

## Disponibilidade do PC

- **Energia:** o setup desliga a suspensão e a hibernação na tomada. A tela continua desligando sozinha.
- **Login automático do Windows (opcional):** o Certisign Desktop e o agente só rodam com o usuário **logado**. Depois de uma queda de energia ou de uma atualização do Windows, o PC volta para a tela de login e a assinatura remota para até alguém entrar. Para ligar o login automático, use o **Autologon** da Microsoft Sysinternals (<https://learn.microsoft.com/sysinternals/downloads/autologon>), que guarda a senha criptografada.
  - **Risco:** qualquer pessoa com acesso físico ao PC entra no Windows e no Certisign Desktop logado, e quem entra como esse usuário consegue, com esforço técnico, recuperar o PIN guardado. Mesmo assim, cada assinatura ainda exige o código e-Token, que só existe no iPhone. Só ligue se o PC ficar num lugar de confiança, e bloqueie a tela (Win+L) quando sair de perto. O bloqueio de tela **não** atrapalha a assinatura remota.
- **Religar após queda de energia:** se a BIOS permitir, ative "Restore on AC power loss = Power On".
- **Wake-on-LAN (opcional):** não é necessário, porque o PC fica ligado. Se você quiser desligá-lo à noite, dá para acordá-lo remotamente pelo app do roteador, se ele tiver essa função (procure "Wake on LAN" no app). Para isso, ative WoL na BIOS e em Gerenciador de Dispositivos → placa de rede → Gerenciamento de energia.

## Limitações conhecidas

- Depende de o PC de casa estar ligado, com internet, com o usuário logado e com o Certisign Desktop logado.
- Até cerca de 10 s para o PC pegar o pedido. O prazo é de 90 s para o PC pegar o pedido e de 3 min para digitar o código e-Token.
- Cada assinatura pede um código e-Token novo. É a segunda verificação da Certisign e não dá para evitar com o Certisign Desktop. Para "tocar e assinar" sem código, o caminho é a API de assinatura em nuvem (Certillion/RemoteID, com sessão de até 24h).
- O preenchimento automático depende do layout atual da janela do Certisign Desktop. Se uma atualização mudar a janela, o pedido expira sem estragar nada até o agente ser ajustado.
- Vale para **receituário, atestado e a contra-assinatura da dentista nas evoluções** (em lote, em Documentos no app: um código e-Token costuma valer para a sequência inteira). A evolução só pode ser assinada pela dentista depois que o paciente assina. A contra-assinatura de anamnese continua só no PC.
- O status no iPhone é atualizado por polling, não por notificação push.
- Não foi possível testar daqui o preenchimento com o PIN e o código reais, nem o comportamento da Certisign com código errado. A detecção da janela e o cancelamento por mensagem foram testados nesta máquina em 2026-12-02; o cancelamento devolve "A ação foi cancelada pelo usuário" (0x80090036).

## Trocar no futuro por uma API de PSC

O backend já escolhe o provedor de assinatura em `app/src/lib/signature/index.ts` (`SIGNATURE_PROVIDER`: `certisign`, `psc`, `local_agent`). Com uma API de PSC (Certisign direto ou BRy), basta mudar o provedor e remover o painel "Assinar pelo PC de casa" (`RemoteSignPanel`). As telas de emissão não mudam.
