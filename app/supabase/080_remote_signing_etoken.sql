-- Assinatura pelo PC de casa: o Certisign Desktop não manda push, ele abre a
-- janela "Solicitação de PIN" (PIN + e-Token) no PC. O agente preenche o PIN
-- (guardado criptografado só no PC) e o código e-Token, que a dentista digita
-- no iPhone. Ver agent/REMOTE_SIGNING.md.

alter table remote_sign_jobs
  -- A janela de PIN abriu no PC: o iPhone passa a pedir o código e-Token.
  add column needs_code         boolean not null default false,
  add column code_requested_at  timestamptz,
  -- Código e-Token digitado no iPhone. Transitório: o backend apaga assim que
  -- entrega ao agente (e ao terminar o pedido). Nunca vai pra log.
  add column otp_code           text,
  -- Aviso pro iPhone (ex.: "código não aceito, digite o novo").
  add column code_message       text;
