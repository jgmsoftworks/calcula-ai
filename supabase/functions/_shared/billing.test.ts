import type { AppDatabaseClient } from './database.ts';
import type Stripe from 'npm:stripe@22.6.0';
import { afterEach, beforeEach, it, vi } from 'vitest';
vi.stubGlobal('Deno', { env: { get: (name: string) => process.env[name], set: (name: string, value: string) => { process.env[name] = value; }, delete: (name: string) => { delete process.env[name]; } } });
import { purchaseReceipt, checkoutState, subscriptionEnd, invoiceSubscription, maskedEmail } from './billingRules.ts';
import { paymentEmail, sendPaymentEmail } from './billingEmails.ts';
import { fulfillCheckout, withBillingLock, initialBillingPassword } from './billing.ts';
import nodemailer from 'npm:nodemailer@10.0.13';
import { GMAIL_SENDER, smtpMessageId } from './billingSmtp.ts';
import { billingWebhookSecret } from './billingWebhook.ts';

// Each test starts with no mail/billing credentials from the host environment;
// tests set only the fictitious values they need. The live-SMTP guard stays active.
const ISOLATED_ENV = ['GMAIL_SMTP_PASSWORD', 'RESEND_API_KEY', 'PAYMENTS_EMAIL_FROM', 'STRIPE_WEBHOOK_SECRET'] as const;
let savedEnv: Record<string, string | undefined> = {};
beforeEach(() => { savedEnv = Object.fromEntries(ISOLATED_ENV.map(name => [name, process.env[name]])); for (const name of ISOLATED_ENV) delete process.env[name]; });
afterEach(() => { for (const name of ISOLATED_ENV) { const value = savedEnv[name]; if (value === undefined) delete process.env[name]; else process.env[name] = value; } });

function assert(condition: unknown, message = 'assertion failed'): asserts condition { if (!condition) throw new Error(message); }
async function rejects(action: () => Promise<unknown>, expected: string) {
  try { await action(); } catch (error) { assert(String(error).includes(expected), String(error)); return; }
  throw new Error(`Expected ${expected}`);
}
const future = Math.floor(Date.now() / 1000) + 86400;
const session = { id: 'cs_test_fixture', mode: 'subscription', customer: 'cus_fixture', subscription: 'sub_fixture', status: 'complete', payment_status: 'paid', customer_details: { email: 'BUYER@example.invalid' } };
const subscription = { id: 'sub_fixture', customer: 'cus_fixture', status: 'active', items: { data: [{ current_period_end: future, price: { id: 'price_fixture', product: 'prod_fixture' } }] } };

type FixtureUser = { id: string; email: string; email_confirmed_at: string | null; last_sign_in_at: string | null; app_metadata?: { billing_signup_id: string } };
type CreateUserInput = { email: string; password: string; email_confirm: boolean; app_metadata: { billing_signup_id: string }; user_metadata: { full_name: string; created_from_stripe: boolean } };
type MailPayload = { from: string; to: string[]; subject: string; html: string; text: string; reply_to: string };
type FixtureRow = Record<string, unknown> & { key?: string; payload?: MailPayload | { password: string; owner: string } | null };
type QueryResult = { data?: FixtureRow | null; error: { message: string } | null };
type RpcArgs = { job_key: string; token: string; completed?: boolean };
// In-memory persistence and Auth doubles; no Stripe, Supabase, or email calls.
function fixture(options: { existingUser?: boolean; mailFailure?: boolean; unpaid?: boolean; failProfile?: boolean; createFailure?: boolean; createResponseLost?: boolean; createRace?: boolean } = {}) {
  const rows: Record<string, FixtureRow[]> = { billing_checkouts: [], billing_emails: [], profiles: [] };
  const users: FixtureUser[] = options.existingUser ? [{ id: 'user_existing', email: 'buyer@example.invalid', email_confirmed_at: '2026-01-01', last_sign_in_at: '2026-01-01' }] : [];
  let generated = 0, sent = 0;
  const creations: CreateUserInput[] = [], messages: MailPayload[] = [];
  const rpcCalls: RpcArgs[] = [];
  const db = {
    rpc: (_name: string, args: RpcArgs) => { rpcCalls.push(args); return Promise.resolve({ data: 'claimed', error: null }); },
    auth: { admin: {
      getUserById: (id: string) => Promise.resolve({ data: { user: users.find(u => u.id === id) }, error: null }),
      listUsers: () => Promise.resolve({ data: { users }, error: null }),
      createUser: (input: CreateUserInput) => {
        creations.push(input);
        if (options.createFailure) return Promise.resolve({ data: {}, error: { message: 'Auth unavailable' } });
        if (options.createRace) {
          users.push({ id: 'user_race', email: input.email, email_confirmed_at: '2026-01-01', last_sign_in_at: '2026-01-01' });
          return Promise.resolve({ data: {}, error: { message: 'Email exists' } });
        }
        const user = { id: 'user_new', email: input.email, email_confirmed_at: '2026-01-01', last_sign_in_at: null, app_metadata: input.app_metadata };
        users.push(user);
        return Promise.resolve(options.createResponseLost ? { data: {}, error: { message: 'Response lost' } } : { data: { user }, error: null });
      },
      generateLink: ({ email, type }: { email: string; type: 'invite' | 'recovery' }) => {
        generated++;
        let user = users.find(u => u.email === email);
        if (!user) { user = { id: 'user_new', email, email_confirmed_at: null, last_sign_in_at: null }; users.push(user); }
        return Promise.resolve({ data: { user, properties: { hashed_token: 'fake-token-for-tests-only', verification_type: type } }, error: null });
      },
    } },
    from: (table: string) => {
      const filters: [string, unknown][] = [];
      let mode = 'select';
      let values: FixtureRow = {};
      const query = {
        select: () => query, eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
        maybeSingle: () => query,
        insert: (v: FixtureRow) => { mode = 'insert'; values = v; return query; },
        upsert: (v: FixtureRow) => { mode = 'upsert'; values = v; return query; },
        update: (v: FixtureRow) => { mode = 'update'; values = v; return query; },
        then: (resolve: (value: QueryResult) => unknown) => {
          if (options.failProfile && table === 'profiles' && mode === 'upsert') return resolve({ error: { message: 'DB unavailable' } });
          const matches = (row: FixtureRow) => filters.every(([key, value]) => row[key] === value);
          if (mode === 'insert') rows[table].push({ ...values });
          if (mode === 'upsert') {
            const key = table === 'profiles' ? 'user_id' : 'session_id';
            const old = rows[table].find(r => r[key] === values[key]);
            if (old) Object.assign(old, values); else rows[table].push({ ...values });
          }
          if (mode === 'update') rows[table].filter(matches).forEach(r => Object.assign(r, values));
          return resolve({ data: rows[table].find(matches) ?? null, error: null });
        },
      }; return query;
    },
  };
  const current = { ...session, payment_status: options.unpaid ? 'unpaid' : 'paid' };
  const stripe = { checkout: { sessions: { retrieve: () => Promise.resolve(current) } }, subscriptions: { retrieve: () => Promise.resolve(subscription) }, customers: { retrieve: () => Promise.resolve({ id: 'cus_fixture', email: 'buyer@example.invalid', name: 'Buyer' }) } };
  return { db: db as unknown as AppDatabaseClient, stripe: stripe as unknown as Stripe, rows, users, rpcCalls, current, creations, messages, get mail() { return rows.billing_emails.find(row => row.key === `checkout:${session.id}:approved`); }, get generated() { return generated; }, get sent() { return sent; }, fetch: (_url: RequestInfo | URL, init?: RequestInit) => { sent++; messages.push(JSON.parse(String(init?.body))); return Promise.resolve(new Response(options.mailFailure ? '{}' : '{"id":"mail_fixture"}', { status: options.mailFailure ? 503 : 200 })); } };
}
async function withTransport(f: ReturnType<typeof fixture>, action: () => Promise<void>) {
  const originalFetch = globalThis.fetch;
  Deno.env.set('RESEND_API_KEY', 'fake-test-key'); Deno.env.set('PAYMENTS_EMAIL_FROM', 'test@example.invalid');
  globalThis.fetch = f.fetch;
  try { await action(); } finally { globalThis.fetch = originalFetch; Deno.env.delete('RESEND_API_KEY'); Deno.env.delete('PAYMENTS_EMAIL_FROM'); }
}
const run = (f: ReturnType<typeof fixture>) => fulfillCheckout(f.db, f.stripe, session.id, false, () => Promise.resolve('professional'));

it('a paid app checkout converts the original trial account even if the billing email changes', async () => {
  const f = fixture({ existingUser: true });
  f.rows.profiles.push({ user_id: 'user_existing', plan: 'lite', access_mode: 'trial', trial_ends_at: '2020-01-01' });
  Object.assign(f.current, { metadata: { user_id: 'user_existing' }, customer_details: { email: 'payer@example.invalid' } });
  await withTransport(f, async () => {
    await fulfillCheckout(f.db, f.stripe, session.id, false, () => Promise.resolve('lite'));
    assert(f.creations.length === 0, 'must not create another account');
    assert(f.rows.profiles.length === 1);
    assert(f.rows.profiles[0].access_mode === 'subscription');
    assert(f.rows.profiles[0].plan === 'lite');
    assert(f.rows.profiles[0].trial_ends_at === null);
    assert(f.rows.billing_checkouts[0].user_id === 'user_existing');
  });
});
it('pending payment leaves trial entitlements untouched', async () => {
  const f = fixture({ existingUser: true, unpaid: true });
  const trial = { user_id: 'user_existing', plan: 'lite', access_mode: 'trial', trial_ends_at: '2020-01-01' };
  f.rows.profiles.push({ ...trial });
  Object.assign(f.current, { metadata: { user_id: 'user_existing' } });
  await withTransport(f, async () => { await run(f); assert(JSON.stringify(f.rows.profiles[0]) === JSON.stringify(trial)); });
});
it('a missing account binding never falls back to creating a second account', async () => {
  const f = fixture({ existingUser: true });
  Object.assign(f.current, { metadata: { user_id: 'missing_account' } });
  await rejects(() => run(f), 'checkout_account_not_found');
  assert(f.creations.length === 0);
  assert(f.rows.profiles.length === 0);
});

it('webhook signing configuration reads the environment or server-only Vault RPC', async () => {
  Deno.env.set('STRIPE_WEBHOOK_SECRET', 'whsec_fixture_env');
  try { assert(await billingWebhookSecret({ rpc: () => { throw new Error('unnecessary lookup'); } }) === 'whsec_fixture_env'); }
  finally { Deno.env.delete('STRIPE_WEBHOOK_SECRET'); }
  assert(await billingWebhookSecret({ rpc: (name: string) => { assert(name === 'billing_webhook_signing_secret'); return { data: 'whsec_fixture_vault', error: null }; } }) === 'whsec_fixture_vault');
});
it('missing or inaccessible Vault signing configuration fails closed', async () => {
  for (const result of [{ data: null }, { data: 'invalid' }, { data: null, error: { message: 'private backend detail' } }]) {
    await rejects(() => billingWebhookSecret({ rpc: () => result }), 'webhook_signing_configuration_unavailable');
  }
});

it('paid, complete, active is approved; unpaid/open never grants access', () => {
  assert(checkoutState(session, subscription) === 'approved');
  assert(checkoutState({ ...session, payment_status: 'unpaid' }, subscription) === 'pending');
  assert(checkoutState({ ...session, status: 'open' }, subscription) === 'pending');
  assert(checkoutState(session, { status: 'canceled' }) === 'failed');
});
it('valid trial is distinct from a paid purchase', () => {
  assert(checkoutState({ ...session, payment_status: 'no_payment_required' }, { status: 'trialing', trial_end: future }) === 'trial');
  assert(checkoutState({ ...session, payment_status: 'no_payment_required' }, { status: 'trialing', trial_end: 1 }) !== 'trial');
});
it('uses subscription item period and supports new invoice parent', () => {
  assert(subscriptionEnd(subscription) === new Date(future * 1000).toISOString());
  assert(invoiceSubscription({ parent: { subscription_details: { subscription: { id: 'sub_new' } } } }) === 'sub_new');
  assert(invoiceSubscription({ subscription: 'sub_legacy' }) === 'sub_legacy');
});
it('pending checkout emails once and never creates an account or profile', async () => {
  const f = fixture({ unpaid: true });
  await withTransport(f, async () => { await run(f); await run(f); });
  assert(f.users.length === 0 && f.rows.profiles.length === 0 && f.generated === 0);
  assert(f.sent === 1 && f.rows.billing_checkouts[0].status === 'pending');
});
it('new paid buyer gets one account, correct plan and one initial-password email on retry', async () => {
  const f = fixture();
  await withTransport(f, async () => { await run(f); await run(f); });
  assert(f.users.length === 1 && f.rows.profiles[0].plan === 'professional');
  assert(f.rows.profiles[0].subscription_status === 'active');
  assert(f.rows.billing_checkouts[0].email === 'buyer@example.invalid');
  assert(f.sent === 1 && f.mail.payload === null);
  assert(f.creations.length === 1 && f.generated === 0);
  assert(f.messages[0].text.includes(`Senha inicial: ${f.creations[0].password}`));
  assert(f.messages[0].html.includes('Esta senha é temporária'));
  assert(f.rows.billing_emails.find(row => row.key.startsWith('signup:')).payload === null);
});
it('checkout and invoice replays keep first-login guidance until Auth clears the signup marker', async () => {
  const f = fixture();
  const needsSetup = () => f.rows.billing_checkouts[0].needs_password_setup;
  await withTransport(f, async () => {
    await run(f);
    assert(needsSetup() === true);
    assert(f.rows.billing_emails.every(row => row.payload === null));

    // Both events fulfill the same checkout, even after the mail payload is gone.
    await run(f);
    assert(needsSetup() === true, 'a second event hid the temporary password instructions');
    f.users[0].last_sign_in_at = '2026-12-26T12:45:00Z';
    await run(f);
    assert(needsSetup() === true, 'signing in does not change the password');

    // The Auth trigger removes this marker on an actual password change.
    delete f.users[0].app_metadata;
    await run(f);
    assert(needsSetup() === false, 'completed setup must not be requested again');
    assert(f.users.length === 1 && f.creations.length === 1 && f.sent === 1 && f.generated === 0);
    assert(f.rows.billing_emails.every(row => row.payload === null));
  });
});
it('existing buyer keeps account and password; no activation token is generated', async () => {
  const f = fixture({ existingUser: true });
  await withTransport(f, () => run(f));
  assert(f.generated === 0 && f.users.length === 1);
  assert(f.rows.profiles[0].user_id === 'user_existing');
  assert(f.rows.billing_checkouts[0].needs_password_setup === false);
});
it('provider failure stays unsent and propagates for Stripe retry', async () => {
  const f = fixture({ mailFailure: true });
  await withTransport(f, async () => { await rejects(() => run(f), 'payment_email_provider_503'); });
  assert(!f.mail.sent_at && !!f.mail.payload);
  assert(f.rpcCalls.at(-1).completed === false);
});
it('profile failure cannot be announced as access granted', async () => {
  const f = fixture({ failProfile: true });
  await withTransport(f, async () => { await rejects(() => run(f), 'billing_profile_update_failed'); });
  assert(f.sent === 0 && f.rows.billing_checkouts.length === 0);
});
it('late pending/failure cannot replace an approved checkout', async () => {
  const f = fixture();
  await withTransport(f, async () => { await run(f); f.current.payment_status = 'unpaid'; await run(f); });
  assert(f.sent === 1 && f.rows.billing_checkouts[0].status === 'approved');
});
it('busy event lock requests retry; completed event skips work', async () => {
  let called = false;
  await rejects(() => withBillingLock({ rpc: () => ({ data: 'busy' }) }, 'evt_fixture', async () => { called = true; }, true), 'billing_processing_retry');
  await withBillingLock({ rpc: () => ({ data: 'done' }) }, 'evt_fixture', async () => { called = true; }, true);
  assert(!called);
});
it('message escaping, canonical login and masked status response', () => {
  const mail = paymentEmail('approved', 'buyer@example.invalid', '<script>');
  assert(!mail.html.includes('<script>') && mail.html.includes('&lt;script&gt;'));
  assert(mail.html.includes('https://calculaaibr.com/auth?mode=login'));
  assert(maskedEmail('buyer@example.invalid') === 'bu***@example.invalid');
  assert(!paymentEmail('pending', 'buyer@example.invalid', 'Iniciante').html.includes('Entrar na Calcula Aí'));
});
it('unconfigured mail cannot return false success', async () => {
  Deno.env.delete('GMAIL_SMTP_PASSWORD');
  Deno.env.delete('RESEND_API_KEY'); Deno.env.delete('PAYMENTS_EMAIL_FROM');
  const f = fixture();
  await rejects(() => sendPaymentEmail(f.db, 'missing_config', async () => ({ to: 'buyer@example.invalid', ...paymentEmail('pending','buyer@example.invalid','Iniciante') })), 'payment_email_not_configured');
});

it('Gmail accepts the real SMTP receipt once and closes the transport', async () => {
  const sendMail = vi.fn().mockResolvedValue({ messageId: 'smtp_fixture', accepted: ['buyer@example.invalid'], rejected: [] });
  const close = vi.fn();
  const create = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close } as ReturnType<typeof nodemailer.createTransport>);
  Deno.env.set('GMAIL_SMTP_PASSWORD', 'fake-smtp-test-password');
  const f = fixture();
  try {
    await run(f); await run(f);
    assert(sendMail.mock.calls.length === 1 && close.mock.calls.length === 1);
    assert(f.mail.provider_id === 'smtp_fixture' && f.mail.payload === null);
    assert((create.mock.calls[0][0] as { port: number; secure: boolean }).port === 465 && (create.mock.calls[0][0] as { port: number; secure: boolean }).secure === true);
    assert(sendMail.mock.calls[0][0].from === GMAIL_SENDER);
    assert(await smtpMessageId('same-key') === await smtpMessageId('same-key'));
    assert(await smtpMessageId('same-key') !== await smtpMessageId('another-key'));
  } finally { create.mockRestore(); Deno.env.delete('GMAIL_SMTP_PASSWORD'); }
});

it('Gmail failures and rejected recipients remain unsent without leaking provider details', async () => {
  for (const reject of [false, true]) {
    const sendMail = reject
      ? vi.fn().mockResolvedValue({ messageId: 'smtp_fixture', accepted: [], rejected: ['buyer@example.invalid'] })
      : vi.fn().mockRejectedValue(new Error('private SMTP server detail'));
    const close = vi.fn();
    const create = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close } as ReturnType<typeof nodemailer.createTransport>);
    Deno.env.set('GMAIL_SMTP_PASSWORD', 'fake-smtp-test-password');
    const f = fixture();
    try {
      await rejects(() => run(f), 'payment_email_smtp_failed');
      assert(!f.mail.sent_at && !!f.mail.payload);
      assert(close.mock.calls.length === 1 && f.rpcCalls.at(-1).completed === false);
    } finally { create.mockRestore(); Deno.env.delete('GMAIL_SMTP_PASSWORD'); }
  }
});


it('initial passwords are individual and generated with enough random bytes', () => {
  const first = initialBillingPassword(), second = initialBillingPassword();
  assert(first !== second && /^Ca1![A-Za-z0-9_-]{24}$/.test(first));
});
it('retry after a profile failure preserves the exact account password', async () => {
  const options = { failProfile: true };
  const f = fixture(options);
  await withTransport(f, async () => {
    await rejects(() => run(f), 'billing_profile_update_failed');
    const password = f.creations[0].password;
    options.failProfile = false;
    await run(f);
    assert(f.creations.length === 1 && f.messages[0].text.includes(`Senha inicial: ${password}`));
    assert(f.rows.billing_emails.every(row => row.payload === null));
  });
});
it('retry after an email failure keeps the same password and clears it after acceptance', async () => {
  const options = { mailFailure: true };
  const f = fixture(options);
  await withTransport(f, async () => {
    await rejects(() => run(f), 'payment_email_provider_503');
    const password = f.creations[0].password;
    options.mailFailure = false;
    await run(f);
    assert(f.creations.length === 1 && f.messages.length === 2);
    assert(f.messages.every(message => message.text.includes(`Senha inicial: ${password}`)));
    assert(f.rows.billing_emails.every(row => row.payload === null));
  });
});
it('lost Auth response reuses the account tagged by this signup', async () => {
  const f = fixture({ createResponseLost: true });
  await withTransport(f, () => run(f));
  assert(f.users.length === 1 && f.creations.length === 1);
  assert(f.messages[0].text.includes(`Senha inicial: ${f.creations[0].password}`));
});
it('concurrent pre-existing account never receives the unused generated password', async () => {
  const f = fixture({ createRace: true });
  await withTransport(f, () => run(f));
  assert(f.rows.profiles[0].user_id === 'user_race');
  assert(!f.messages[0].text.includes(f.creations[0].password));
  assert(f.messages[0].text.includes('Sua senha não foi alterada'));
  assert(f.rows.billing_emails.every(row => row.payload === null));
});
it('Auth creation failure cannot send credentials or grant a plan', async () => {
  const f = fixture({ createFailure: true });
  await withTransport(f, () => rejects(() => run(f), 'billing_account_creation_failed'));
  assert(f.sent === 0 && f.rows.profiles.length === 0 && f.rows.billing_checkouts.length === 0);
});
it('pending and failed emails never include credentials; approved and trial require a new password on first sign-in', () => {
  for (const kind of ['pending', 'failed'] as const) {
    const message = paymentEmail(kind, 'buyer@example.invalid', 'Iniciante', { initialPassword: 'test-password-only' });
    assert(!message.text.includes('test-password-only') && !message.html.includes('test-password-only'));
  }
  for (const kind of ['approved', 'trial'] as const) {
    const message = paymentEmail(kind, 'buyer@example.invalid', 'Iniciante', { initialPassword: 'test-password-only' });
    assert(message.text.includes('Seu login: buyer@example.invalid') && message.text.includes('Senha inicial: test-password-only'));
    for (const body of [message.text, message.html]) {
      assert(body.includes('Esta senha é temporária'));
      assert(body.includes('Ao entrar pela primeira vez, você precisará criar sua própria senha'));
    }
  }
});


it('puts the initial password in one selectable block without leaking it to the sign-in URL', () => {
  const password = 'mobile<copy>&only';
  const message = paymentEmail('approved', 'buyer@example.invalid', 'Profissional', { initialPassword: password });
  assert(message.html.includes('>mobile&lt;copy&gt;&amp;only</strong>'));
  assert(message.html.includes('user-select:all'));
  assert(message.html.includes('href="https://calculaaibr.com/auth?mode=login"'));
  assert(!message.html.includes(password));
  for (const body of [message.html, message.text]) {
    assert(body.includes('Copiar') && body.includes('Colar'));
  }
  const existing = paymentEmail('approved', 'buyer@example.invalid', 'Profissional');
  assert(!existing.html.includes('Sua senha temporária') && !existing.text.includes('Copiar'));
});

it('keeps the brand assets public and credentials out of links and notification previews', () => {
  const email = 'sample@example.invalid';
  const password = 'sample-copy-only!';
  const { html, subject, text } = paymentEmail('approved', email, 'Profissional', { initialPassword: password });
  assert(html.includes('src="https://calculaaibr.com/assets/logo-calculaai.png" alt="Calcula Aí"'));
  assert(html.includes('src="https://calculaivendas.com/images/chefs-planos.webp"'));
  assert(html.includes('Pagamento aprovado') && html.includes('Profissional'));
  assert([html, text].every(body => body.includes('Segure a senha e toque em Copiar')));
  assert(text.includes('Sua conta foi criada. Entre com o e-mail usado no pagamento e a senha abaixo.'));
  assert(html.split(password).length === 2 && text.split(password).length === 2);
  const preview = html.slice(0, html.indexOf('<table'));
  const addresses = html.match(/(?:src|href)="[^"]*"/g) ?? [];
  assert(addresses.length === 4);
  for (const value of [subject, preview, ...addresses]) {
    assert(!value.includes(password) && !value.includes(email));
  }
  assert(!/<script|onclick=|javascript:/i.test(html));
});

it('only approved checkouts get a success badge and only new logins get password instructions', () => {
  for (const kind of ['failed', 'pending', 'trial'] as const) {
    assert(!paymentEmail(kind, 'buyer@example.invalid', 'Profissional').html.includes('Pagamento aprovado'));
  }
  const setupLink = 'https://calculaaibr.com/reset-password#token_hash=sample&type=invite';
  const activation = paymentEmail('approved', 'buyer@example.invalid', 'Iniciante', { setupLink });
  assert(activation.html.includes('href="https://calculaaibr.com/reset-password#token_hash=sample&amp;type=invite"'));
  assert(!activation.html.includes('Copiar') && !activation.text.includes('Senha inicial'));
});

it('billing lock releases after failure and preserves the existing error precedence', async () => {
  const original = new Error('action_failed');
  for (const releaseError of [null, { message: 'release failed' }]) {
    const calls: { name: string; completed?: boolean }[] = [];
    const db = { rpc: (name: string, args: RpcArgs) => {
      calls.push({ name, completed: args.completed });
      return Promise.resolve(name === 'claim_billing_job' ? { data: 'claimed', error: null } : { error: releaseError });
    } };
    await rejects(() => withBillingLock(db, 'fixture', async () => { throw original; }, true), releaseError ? 'billing_lock_release_failed' : 'action_failed');
    assert(calls.length === 2 && calls[1].completed === false);
  }
  let propagated = false;
  try { await withBillingLock({ rpc: () => ({ data: 'claimed', error: null }) }, 'fixture', async () => { throw undefined; }); }
  catch (error) { propagated = true; assert(error === undefined); }
  assert(propagated, 'undefined rejection must still propagate');
});


it('reports only real paid subscriptions and never shares the Checkout session ID', async () => {
  const session = { id: 'cs_live_syntheticSessionABC123', livemode: true, mode: 'subscription',
    payment_status: 'paid', amount_total: 43188, currency: 'brl' };
  const first = await purchaseReceipt(session, 'approved');
  assert(first?.currency === 'BRL' && first.cents === 43188 && /^[0-9a-f]{64}$/.test(first.eventId));
  assert(!JSON.stringify(first).includes(session.id));
  assert((await purchaseReceipt(session, 'approved'))?.eventId === first?.eventId);
  for (const state of ['pending', 'trial', 'failed'] as const) assert(await purchaseReceipt(session, state) === null);
  for (const patch of [{ livemode: false }, { id: 'cs_test_simulated' }, { payment_status: 'unpaid' },
    { amount_total: 0 }, { amount_total: null }, { currency: 'usd' }, { mode: 'setup' }]) {
    assert(await purchaseReceipt({ ...session, ...patch }, 'approved') === null);
  }
});
