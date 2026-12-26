import type { AppDatabaseClient } from './database.ts';
import { APP_URL } from './billingRules.ts';
import { GMAIL_SENDER, sendGmailPayment } from './billingSmtp.ts';

export type EmailKind = 'pending' | 'approved' | 'trial' | 'failed';
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function paymentEmail(kind: EmailKind, email: string, plan: string, options: { setupLink?: string; initialPassword?: string } = {}) {
  const { setupLink, initialPassword } = options;
  const titles = {
    pending: 'Estamos aguardando a aprovação do seu pagamento',
    approved: 'Pagamento aprovado! Seu acesso à Calcula Aí está liberado',
    trial: 'Seu período de teste na Calcula Aí começou',
    failed: 'Não foi possível confirmar seu pagamento',
  };
  const message = {
    pending: 'Recebemos sua solicitação. Assim que o pagamento for aprovado, você receberá outro e-mail com as instruções de acesso. Não é necessário comprar novamente.',
    approved: `Seu plano ${plan} está liberado. ${initialPassword ? 'Sua conta foi criada. Entre com o e-mail usado no pagamento e a senha inicial abaixo.' : setupLink ? 'Use o botão abaixo para definir sua senha pessoal e começar.' : 'Use o e-mail desta compra e sua senha atual para entrar. Sua senha não foi alterada.'}`,
    trial: `Seu plano ${plan} está disponível durante o período de teste contratado. Este e-mail não é uma confirmação de cobrança. ${initialPassword ? 'Entre com o e-mail desta compra e a senha inicial abaixo.' : setupLink ? 'Defina sua senha pessoal para começar.' : 'Entre com sua senha atual.'}`,
    failed: 'Seu pagamento não foi aprovado. Confira a forma de pagamento antes de tentar novamente. Se você acredita que já foi cobrado, fale com nosso suporte.',
  }[kind];
  const link = setupLink ?? `${APP_URL}/auth?mode=login`;
  const button = setupLink ? 'Definir minha senha e acessar' : 'Entrar na Calcula Aí';
  const access = kind === 'approved' || kind === 'trial';
  const changeAdvice = 'Esta senha é temporária. Ao entrar pela primeira vez, você precisará criar sua própria senha para acessar a plataforma.';
  const recoveryAdvice = 'Se precisar recuperar o acesso, use “Esqueceu sua senha?” na tela de entrada.';
  const copyAdvice = 'No celular, toque e segure a senha. Selecione a senha inteira e toque em Copiar. Na tela de entrada, toque e segure o campo Senha e escolha Colar.';
  const text = `${titles[kind]}\n\n${message}\n\n${access ? `Seu login: ${email}\n${initialPassword ? `Senha inicial: ${initialPassword}\n\n${copyAdvice}\n\n${changeAdvice}\n` : ''}${button}: ${link}\n\n${recoveryAdvice}\n\n` : ''}Suporte: calculaai.adm@gmail.com`;
  // Keep the password selectable as one text node. Mail clients do not run clipboard scripts.
  const html = `<div lang="pt-BR" style="background:#f4f7fb;padding:18px 6px;font:16px/1.5 Arial,sans-serif;color:#19263d">
    <div style="max-width:540px;margin:auto;background:#fff;border-radius:16px;padding:20px 12px;overflow-wrap:anywhere">
      <p style="font-size:21px;font-weight:bold;color:#1d4ed8;margin:0">Calcula Aí</p>
      <h1 style="font-size:23px;line-height:1.25;margin:16px 0">${escape(titles[kind])}</h1>
      <p>${escape(message)}</p>
      ${access ? `
        <p>Seu login<br><strong style="word-break:break-all">${escape(email)}</strong></p>
        ${initialPassword ? `
          <p style="margin:16px 0 4px;font-weight:bold">Sua senha temporária</p>
          <strong dir="ltr" style="display:block;background:#eff6ff;padding:14px 4px;border-radius:8px;color:#102959;font:700 16px/1.5 monospace;text-align:center;word-break:break-all;-webkit-user-select:all;user-select:all">${escape(initialPassword)}</strong>
          <p>${copyAdvice}</p>` : ''}
        <p style="margin:20px 0"><a href="${escape(link)}" style="background:#1d4ed8;color:#fff;padding:15px 12px;border-radius:10px;text-decoration:none;display:block;text-align:center;font-size:18px;font-weight:bold">${button}</a></p>
        ${initialPassword ? `<p>${changeAdvice}</p>` : ''}
        <p style="color:#42526b">${recoveryAdvice}</p>` : ''}
      <p style="color:#42526b">Precisa de ajuda? <a style="color:#1d4ed8" href="mailto:calculaai.adm@gmail.com">Fale com o suporte</a>.</p>
    </div>
  </div>`;
  return { subject: titles[kind], html, text };
}

// The webhook retries on transport failure. A provider acceptance is persisted;
// repeated Stripe events reuse the same receipt. SMTP has no provider-side
// idempotency: acceptance followed by a lost receipt can still cause a retry.
export async function sendPaymentEmail(db: AppDatabaseClient, key: string, build: () => Promise<{ to: string; subject: string; html: string; text: string }>) {
  const { data: existing, error: readError } = await db.from('billing_emails').select('*').eq('key', key).maybeSingle();
  if (readError) throw new Error('email_state_read_failed');
  if (existing?.sent_at) return;
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const gmail = !!Deno.env.get('GMAIL_SMTP_PASSWORD');
  const from = gmail ? GMAIL_SENDER : Deno.env.get('PAYMENTS_EMAIL_FROM');
  if (!from || (!gmail && !apiKey)) throw new Error('payment_email_not_configured');
  let payload = existing?.payload as (Parameters<typeof sendGmailPayment>[1] & { from: string }) | null | undefined;
  if (!payload) {
    const content = await build();
    payload = { from, to: [content.to], subject: content.subject, html: content.html, text: content.text, reply_to: 'calculaai.adm@gmail.com' };
    const { error } = await db.from('billing_emails').insert({ key, payload });
    if (error) throw new Error('email_queue_failed');
  }
  let providerId: string;
  if (gmail) {
    providerId = await sendGmailPayment(key, payload);
  } else {
    const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`payment_email_provider_${response.status}`);
    const result = await response.json();
    if (!result.id) throw new Error('payment_email_provider_missing_id');
    providerId = result.id;
  }
  const { error } = await db.from('billing_emails').update({ sent_at: new Date().toISOString(), provider_id: providerId, payload: null }).eq('key', key);
  if (error) throw new Error('email_receipt_write_failed');
}
