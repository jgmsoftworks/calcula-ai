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
  const firstLogin = 'Sua conta foi criada. Entre com o e-mail usado no pagamento e a senha abaixo.';
  const message = {
    pending: 'Recebemos sua solicitação. Assim que o pagamento for aprovado, você receberá outro e-mail com as instruções de acesso. Não é necessário comprar novamente.',
    approved: `Seu plano ${plan} está liberado. ${initialPassword ? firstLogin : setupLink ? 'Use o botão abaixo para definir sua senha pessoal e começar.' : 'Use o e-mail desta compra e sua senha atual para entrar. Sua senha não foi alterada.'}`,
    trial: `Seu plano ${plan} está disponível durante o período de teste contratado. Este e-mail não é uma confirmação de cobrança. ${initialPassword ? 'Entre com o e-mail desta compra e a senha inicial abaixo.' : setupLink ? 'Defina sua senha pessoal para começar.' : 'Entre com sua senha atual.'}`,
    failed: 'Seu pagamento não foi aprovado. Confira a forma de pagamento antes de tentar novamente. Se você acredita que já foi cobrado, fale com nosso suporte.',
  }[kind];
  const link = setupLink ?? `${APP_URL}/auth?mode=login`;
  const button = setupLink ? 'Definir minha senha e acessar' : 'Entrar na Calcula Aí';
  const access = kind === 'approved' || kind === 'trial';
  const changeAdvice = 'Esta senha é temporária. Ao entrar pela primeira vez, você precisará criar sua própria senha para acessar a plataforma.';
  const recoveryAdvice = 'Se precisar recuperar o acesso, use “Esqueceu sua senha?” na tela de entrada.';
  const copyAdvice = 'Segure a senha e toque em Copiar. Na tela de entrada, segure o campo Senha e toque em Colar.';
  const text = `${titles[kind]}\n\n${message}\n\n${access ? `Seu login: ${email}\n${initialPassword ? `Senha inicial: ${initialPassword}\n\n${copyAdvice}\n\n${changeAdvice}\n` : ''}${button}: ${link}\n\n${recoveryAdvice}\n\n` : ''}Suporte: calculaai.adm@gmail.com`;
  const approved = kind === 'approved';
  const preheader = approved && initialPassword
    ? 'Sua conta foi criada. Use o e-mail da compra e a senha temporária para entrar. No primeiro acesso, você vai escolher sua própria senha.'
    : titles[kind];
  // A fixed asset URL keeps the recipient and credentials out of image requests.
  // Give the password its own text node for native selection in mail clients.
  const html = `<div lang="pt-BR" style="margin:0;background-color:#f3f5fc;color:#19213b;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preheader}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;border-spacing:0">
      <tr><td align="center" style="padding:20px 6px">
        <table role="presentation" width="100%" bgcolor="#ffffff" cellpadding="0" cellspacing="0" border="0"
          style="width:100%;max-width:560px;table-layout:fixed;background-color:#ffffff;border:1px solid #e1e6f4;border-radius:22px;border-spacing:0;text-align:left;color:#19213b">
          <tr><td style="padding:18px 6% 0;border-radius:22px 22px 0 0;background-color:#ffffff;background-image:linear-gradient(105deg,#ffffff 30%,#f1f5ff 70%,#f8f2ff 100%);border-bottom:1px solid #e7eaf6">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed">
              <tr>
                <td width="46%" valign="middle" style="padding:0 0 18px">
                  <img src="${APP_URL}/assets/logo-calculaai.png" alt="Calcula Aí" width="172" style="border:0;display:block;width:100%;max-width:172px;height:auto;font-size:20px;font-weight:bold;color:#2c4dc7">
                </td>
                <td width="54%" valign="bottom" align="right">
                  <img src="https://calculaivendas.com/images/chefs-planos.webp" alt="" width="212" style="display:block;width:96%;max-width:212px;height:auto;border:0">
                </td>
              </tr>
            </table>
          </td></tr>
          <tr><td style="padding:24px 6% 0;overflow-wrap:anywhere">
            ${approved ? `<div style="margin:0 0 12px"><span style="display:inline-block;border-radius:18px;padding:5px 12px;background-color:#e7f8f0;color:#116442;font-weight:bold;font-size:14px;line-height:1.45"><span aria-hidden="true">&#10003;&nbsp;</span> Pagamento aprovado</span></div>` : ''}
            <h1 style="margin:0 0 14px;font-size:27px;letter-spacing:-0.65px;line-height:1.16;color:#151d3e;font-weight:700;text-wrap:balance">${approved ? 'Seu acesso à <span style="color:#2c4dc7;white-space:nowrap">Calcula Aí</span> está liberado!' : escape(titles[kind])}</h1>
            <p style="margin:0 0 18px;line-height:1.55;font-size:16px;color:#374263">${approved && initialPassword
              ? `Seu plano <b style="color:#19213b">${escape(plan)}</b> está liberado. ${firstLogin}`
              : escape(message)}</p>
          </td></tr>
          ${access ? `<tr><td style="padding:0 4%">
            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#f5f7ff" style="table-layout:fixed;width:100%;background-color:#f5f7ff;border:1px solid #dfe5fb;border-spacing:0;border-radius:16px">
              <tr><td style="padding:15px 5%;text-align:left">
                <div style="font-size:15px;color:#475479">Seu login</div>
                <strong style="display:block;font-size:17px;color:#182240;overflow-wrap:anywhere;word-break:break-all">${escape(email)}</strong>
              </td></tr>
              ${initialPassword ? `<tr><td style="padding:14px 1% 0;border-top:1px solid #dfe5fb">
                <div style="margin:0 4% 7px;font-size:15px;color:#475479">
                  <span style="display:inline-block;padding-right:10px">Sua senha temporária</span>
                  <span style="display:inline-block;color:#2c4dc7;font-weight:700">Segure a senha e toque em Copiar</span>
                </div>
                <strong dir="ltr" style="display:block;padding:12px 3px;border:1px solid #cdd7fc;background:#ffffff;border-radius:10px;font-family:'Courier New',monospace;font-size:16px;line-height:1.5;font-weight:700;letter-spacing:-0.45px;text-align:center;color:#182240;overflow-wrap:anywhere;word-break:break-all;-webkit-user-select:all;user-select:all">${escape(initialPassword)}</strong>
                <p style="margin:10px 4% 15px;color:#364264;font-size:16px;line-height:1.55">Na tela de entrada, segure o campo Senha e toque em <b style="color:#2c4dc7">Colar</b>.</p>
              </td></tr>` : ''}
            </table>
          </td></tr>
          <tr><td style="padding:18px 4% 0">
            <a href="${escape(link)}" style="border-radius:14px;display:block;background-color:#2c4dc7;background-image:linear-gradient(105deg,#2c4dc7 8%,#7328b1 85%,#af1188);padding:16px 12px;line-height:1.35;color:#ffffff;text-decoration:none;text-align:center;font-weight:bold;font-size:18px">${button} <span aria-hidden="true">&nbsp;&#8594;</span></a>
          </td></tr>
          ${initialPassword ? `<tr><td style="padding:17px 6% 0;color:#374263;font-size:16px;line-height:1.5">${changeAdvice}</td></tr>` : ''}` : ''}
          <tr><td style="padding:20px 6% 22px;line-height:1.55;color:#505e7c;font-size:15px">
            <div style="border-top:1px solid #e7eaf6;padding-top:16px">${access ? recoveryAdvice + '<br>' : ''}${access ? 'Dificuldade para entrar?' : 'Ficou com alguma dúvida?'} <a href="mailto:calculaai.adm@gmail.com" style="font-weight:bold;color:#2c4dc7;text-decoration:underline">${access ? 'Peça ajuda com o acesso' : 'Fale com a gente'}</a>.</div>
          </td></tr>
        </table>
      </td></tr>
    </table>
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
