import type { Database, AppDatabaseClient, TablesInsert, TablesUpdate } from './database.ts';
import type { User, GenerateLinkProperties } from 'https://esm.sh/@supabase/supabase-js@2.57.2';
import Stripe from 'npm:stripe@22.6.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.2';
import { slugFromStripe } from './planos.ts';
import { APP_URL, checkoutState, invoiceSubscription, normalizedEmail, objectId, subscriptionEnd } from './billingRules.ts';
import { paymentEmail, sendPaymentEmail } from './billingEmails.ts';

export { Stripe, APP_URL, checkoutState, invoiceSubscription, objectId, subscriptionEnd };
export const billingDb = () => createClient<Database>(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
export const billingStripe = () => new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2026-08-26.dahlia', httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2, timeout: 20000 });
function isBillingCustomer(customer: Stripe.Customer | Stripe.DeletedCustomer): customer is Stripe.Customer {
  return !customer.deleted;
}
export async function findBillingUser(db: AppDatabaseClient, email: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error('billing_user_lookup_failed');
    const user = data.users.find((u: User) => normalizedEmail(u.email ?? '') === normalizedEmail(email));
    if (user) return user;
    if (data.users.length < 1000) return null;
  }
}
type BillingLockResult = { data?: unknown; error?: unknown };
export interface BillingLockStore {
  rpc(name: 'claim_billing_job' | 'release_billing_job', args: { job_key: string; token: string; completed?: boolean }): PromiseLike<BillingLockResult> | BillingLockResult;
}
export async function withBillingLock(db: BillingLockStore, key: string, action: () => Promise<void>, once = false) {
  const token = crypto.randomUUID();
  const { data, error } = await db.rpc('claim_billing_job', { job_key: key, token });
  if (error) throw new Error('billing_lock_failed');
  if (data === 'done') return;
  if (data !== 'claimed') throw new Error('billing_processing_retry');
  let completed = false;
  let failed = false;
  let actionError: unknown;
  try { await action(); completed = once; }
  catch (error) { failed = true; actionError = error; }
  // Release failures retain their existing precedence; even `throw undefined`
  // from an action must be propagated when releasing the lock succeeds.
  const { error: releaseError } = await db.rpc('release_billing_job', { job_key: key, token, completed });
  if (releaseError) throw new Error('billing_lock_release_failed');
  if (failed) throw actionError;
}
export async function planForSubscription(subscription: Stripe.Subscription) {
  if (subscription.items.data.length !== 1) throw new Error('unsupported_subscription_items');
  const price = subscription.items.data[0]?.price;
  const plan = await slugFromStripe(objectId(price?.product), price?.id);
  if (!plan || !['lite','professional','enterprise'].includes(plan)) throw new Error('unknown_subscription_plan');
  return plan as 'lite' | 'professional' | 'enterprise';
}
function activationLink(properties: GenerateLinkProperties) {
  if (!properties?.hashed_token) throw new Error('account_activation_link_failed');
  const type = properties.verification_type;
  if (!['invite', 'recovery'].includes(type)) throw new Error('unexpected_activation_type');
  // Fragment avoids sending the activation secret to web servers/analytics.
  return `${APP_URL}/reset-password#token_hash=${encodeURIComponent(properties.hashed_token)}&type=${type}&setup=1`;
}
async function setupLink(db: AppDatabaseClient, email: string, isNew: boolean) {
  const { data, error } = await db.auth.admin.generateLink({ type: isNew ? 'invite' : 'recovery', email, options: { redirectTo: `${APP_URL}/reset-password` } });
  if (error) throw new Error('account_activation_link_failed');
  return activationLink(data.properties);
}
export function initialBillingPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return `Ca1!${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')}`;
}
async function checkoutAccount(db: AppDatabaseClient, email: string, name: string, sessionId: string, accountId?: string) {
  // App checkout metadata is set by the authenticated server endpoint. A payer
  // may edit their billing email; that must never move the plan to another account.
  if (accountId) {
    const { data, error } = await db.auth.admin.getUserById(accountId);
    if (error || !data?.user) throw new Error('checkout_account_not_found');
    return { user: data.user, initialPassword: undefined, signupKey: undefined };
  }
  const key = `signup:${sessionId}`;
  let user = await findBillingUser(db, email);
  const { data: saved, error: readError } = await db.from('billing_emails').select('*').eq('key', key).maybeSingle();
  if (readError) throw new Error('billing_signup_read_failed');
  let credentials = saved?.payload as { password: string; owner: string } | null | undefined;
  if (!user) {
    // Persist before Auth creation so a retry never replaces a password or loses
    // the only copy needed for the first email. This private payload is cleared
    // after the access email is accepted. Never log it or return it to a browser.
    if (saved && !credentials) throw new Error('billing_signup_already_completed');
    if (!credentials) {
      credentials = { password: initialBillingPassword(), owner: crypto.randomUUID() };
      const { error } = await db.from('billing_emails').insert({ key, payload: credentials });
      if (error) throw new Error('billing_signup_queue_failed');
    }
    const { data, error } = await db.auth.admin.createUser({
      email, password: credentials.password, email_confirm: true,
      app_metadata: { billing_signup_id: credentials.owner },
      user_metadata: { full_name: name, created_from_stripe: true },
    });
    if (error || !data?.user) {
      user = await findBillingUser(db, email); // includes an uncertain Auth response / concurrent signup
      if (!user) throw new Error('billing_account_creation_failed');
    } else user = data.user;
  }
  // Never send a generated password for an account another request created.
  // Existing users' passwords are never updated by checkout processing.
  const initialPassword = credentials?.owner && user.app_metadata?.billing_signup_id === credentials.owner && !user.last_sign_in_at
    ? credentials.password as string : undefined;
  return { user, initialPassword, signupKey: saved || credentials ? key : undefined };
}
export async function fulfillCheckout(db: AppDatabaseClient, stripe: Stripe, sessionId: string, failedEvent = false, resolvePlan = planForSubscription) {
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.mode !== 'subscription') return;
  const customerId = objectId(session.customer);
  const subscriptionId = objectId(session.subscription);
  if (!customerId || !subscriptionId) throw new Error('checkout_subscription_missing');
  await withBillingLock(db, `customer:${customerId}`, async () => {
    // Read live Stripe state instead of trusting delayed/out-of-order event data.
    const current = await stripe.checkout.sessions.retrieve(sessionId);
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const customer = await stripe.customers.retrieve(customerId);
    if (!isBillingCustomer(customer)) return;
    const email = normalizedEmail(current.customer_details?.email ?? customer.email ?? '');
    if (!email.includes('@')) throw new Error('checkout_email_missing');
    const plan = await resolvePlan(subscription);
    let state = checkoutState(current, subscription);
    if (failedEvent && state === 'pending') state = 'failed';
    const { data: previous, error: previousError } = await db.from('billing_checkouts').select('*').eq('session_id', sessionId).maybeSingle();
    if (previousError) throw new Error('checkout_state_read_failed');
    // A stale failure/pending event cannot revoke a previously fulfilled checkout.
    if (previous && ['approved','trial'].includes(previous.status) && ['pending','failed'].includes(state)) return;
    let user: User | null = null;
    let needsSetup = false;
    let initialPassword: string | undefined;
    let signupKey: string | undefined;
    if (state === 'approved' || state === 'trial') {
      if (Date.parse(subscriptionEnd(subscription)) <= Date.now()) throw new Error('subscription_expired');
      const account = await checkoutAccount(db, email, customer.name ?? '', sessionId, current.metadata?.user_id);
      user = account.user;
      initialPassword = account.initialPassword;
      signupKey = account.signupKey;
      needsSetup = !!initialPassword || (!user.email_confirmed_at && !user.last_sign_in_at);
      const { data: profile, error: profileReadError } = await db.from('profiles').select('user_id').eq('user_id', user.id).maybeSingle();
      if (profileReadError) throw new Error('billing_profile_read_failed');
      const values: TablesInsert<'profiles'> = {
        user_id: user.id, plan, plan_expires_at: subscriptionEnd(subscription), subscription_status: 'active', access_mode: 'subscription',
        access_blocked_at: null, grace_period_ends_at: null,
        trial_ends_at: subscription.trial_end ? new Date(subscription.trial_end * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      };
      if (!profile) { values.full_name = customer.name ?? ''; values.business_name = customer.name ?? ''; }
      const { error } = await db.from('profiles').upsert(values, { onConflict: 'user_id' });
      if (error) throw new Error('billing_profile_update_failed');
    }
    // Replays can arrive after the initial email payload is cleared. Auth keeps
    // the marker until a password change. Use it for the receipt only, never to issue credentials.
    const needsPasswordSetup = needsSetup || !!user?.app_metadata?.billing_signup_id;
    const { error } = await db.from('billing_checkouts').upsert({ session_id: sessionId, subscription_id: subscriptionId, customer_id: customerId, email, user_id: user?.id ?? previous?.user_id ?? null, plan, status: state, needs_password_setup: needsPasswordSetup, updated_at: new Date().toISOString() });
    if (error) throw new Error('checkout_state_write_failed');
    await sendPaymentEmail(db, `checkout:${sessionId}:${state}`, async () => ({
      to: email,
      ...paymentEmail(state, email, plan === 'professional' ? 'Profissional' : plan === 'enterprise' ? 'Empresarial' : 'Iniciante', {
        initialPassword,
        setupLink: needsSetup && !initialPassword ? await setupLink(db, email, !user.email_confirmed_at) : undefined,
      }),
    }));
    if (signupKey) {
      const { error } = await db.from('billing_emails').update({ payload: null, sent_at: new Date().toISOString() }).eq('key', signupKey);
      if (error) throw new Error('billing_signup_cleanup_failed');
    }
  });
}

export async function syncBillingSubscription(db: AppDatabaseClient, stripe: Stripe, subscriptionId: string) {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId = objectId(subscription.customer)!;
  // Provisioning belongs to completed Checkout only, never subscription.created.
  const { data: checkouts, error } = await db.from('billing_checkouts').select('user_id,email').eq('subscription_id', subscriptionId).not('user_id', 'is', null).limit(1);
  if (error) throw new Error('subscription_mapping_failed');
  let userId = checkouts?.[0]?.user_id;
  if (!userId) {
    const customer = await stripe.customers.retrieve(customerId);
    if (!isBillingCustomer(customer) || !customer.email) return;
    userId = (await findBillingUser(db, customer.email))?.id;
    if (userId) {
      const { data: legacy, error: legacyError } = await db.from('profiles').select('plan,plan_expires_at,access_mode').eq('user_id', userId).maybeSingle();
      if (legacyError) throw new Error('legacy_profile_lookup_failed');
      // Never grant a free account a paid plan from subscription.created/updated.
      if (!legacy || legacy.access_mode === 'trial' || (!legacy.plan_expires_at && !['professional','enterprise'].includes(legacy.plan))) return;
    }
  }
  if (!userId) return;
  const active = ['active','trialing'].includes(subscription.status);
  // Do not let an old canceled subscription revoke a newer active subscription.
  if (!active) {
    const siblings = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
    if (siblings.data.some((s) => s.id !== subscriptionId && ['active','trialing'].includes(s.status))) return;
  }
  const now = new Date().toISOString();
  const { data: profile, error: profileError } = await db.from('profiles').select('grace_period_ends_at').eq('user_id', userId).maybeSingle();
  if (profileError) throw new Error('subscription_profile_read_failed');
  const values: TablesUpdate<'profiles'> = { updated_at: now };
  if (active) {
    Object.assign(values, { plan: await planForSubscription(subscription), plan_expires_at: subscriptionEnd(subscription), subscription_status: 'active', access_mode: 'subscription', access_blocked_at: null, grace_period_ends_at: null, trial_ends_at: subscription.trial_end ? new Date(subscription.trial_end * 1000).toISOString() : null });
  } else if (subscription.status === 'past_due') {
    const grace = profile?.grace_period_ends_at ?? new Date(Date.now() + 7 * 86400000).toISOString();
    Object.assign(values, { subscription_status: 'past_due', grace_period_ends_at: grace, access_blocked_at: Date.parse(grace) <= Date.now() ? now : null });
  } else if (['canceled','unpaid','incomplete_expired','paused'].includes(subscription.status)) {
    Object.assign(values, { subscription_status: 'canceled', access_blocked_at: now });
  } else return;
  const { error: writeError } = await db.from('profiles').update(values).eq('user_id', userId);
  if (writeError) throw new Error('subscription_profile_update_failed');
  const customer = await stripe.customers.retrieve(customerId);
  if (isBillingCustomer(customer) && customer.email) {
    const email = normalizedEmail(customer.email);
    if (active) {
      const { error } = await db.from('subscription_issues').update({ status: 'resolved', resolved_at: now, updated_at: now }).eq('email', email).in('status', ['pending','contacted']);
      if (error) throw new Error('subscription_issue_resolution_failed');
    } else {
      const { data: issue, error: readError } = await db.from('subscription_issues').select('id').eq('stripe_subscription_id', subscriptionId).in('status', ['pending','contacted']).limit(1).maybeSingle();
      if (readError) throw new Error('subscription_issue_lookup_failed');
      const details = { user_id: userId, email, stripe_customer_id: customerId, stripe_subscription_id: subscriptionId, issue_type: subscription.status === 'past_due' ? 'past_due' : 'subscription_canceled', grace_period_ends_at: values.grace_period_ends_at ?? null, updated_at: now };
      const { error } = issue ? await db.from('subscription_issues').update(details).eq('id', issue.id) : await db.from('subscription_issues').insert({ ...details, status: 'pending' });
      if (error) throw new Error('subscription_issue_write_failed');
    }
  }
}

export async function notifyInvoice(db: AppDatabaseClient, stripe: Stripe, eventInvoice: Pick<Stripe.Invoice, 'id'>, failed: boolean) {
  const invoice = await stripe.invoices.retrieve(eventInvoice.id);
  const subscriptionId = invoiceSubscription(invoice);
  if (!subscriptionId || (failed && invoice.status === 'paid')) return;
  // Checkout sends initial access instructions. This handles renewals/trial conversion.
  if (!failed && (invoice.status !== 'paid' || invoice.billing_reason !== 'subscription_cycle')) return;
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const customer = await stripe.customers.retrieve(objectId(invoice.customer)!);
  if (!isBillingCustomer(customer) || !customer.email) return;
  const email = normalizedEmail(customer.email);
  const plan = await planForSubscription(subscription);
  const key = `invoice:${invoice.id}:${failed ? `failed-${invoice.attempt_count}` : 'approved'}`;
  await withBillingLock(db, `email:${key}`, async () => {
    await sendPaymentEmail(db, key, async () => ({ to: email, ...paymentEmail(failed ? 'failed' : 'approved', email, plan) }));
  });
}
