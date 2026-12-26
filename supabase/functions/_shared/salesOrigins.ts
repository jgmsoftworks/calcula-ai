// Checkout creation dates in Brasília time (UTC-3). Stripe's upper bound is exclusive.
const daySeconds = 86_400;
const sessionLimit = 1_000;
type DateRange = { gte: number; lt: number };

function midnight(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T03:00:00Z');
  if (!Number.isFinite(ms) || ms < 0 || new Date(ms).toISOString().slice(0, 10) !== value) return NaN;
  return ms / 1_000;
}

export function salesPeriod(from: unknown, to: unknown): DateRange | null {
  const gte = midnight(from);
  const lt = midnight(to) + daySeconds;
  return lt > gte && lt - gte <= 31 * daySeconds ? { gte, lt } : null;
}

type StripeId = string | { id: string } | null;
interface Checkout {
  id: string;
  created: number;
  status: string | null;
  mode: string;
  livemode: boolean;
  payment_status: string;
  currency: string | null;
  amount_total: number | null;
  customer_details?: { email: string | null } | null;
  customer_email?: string | null;
  subscription: StripeId;
  payment_link: StripeId;
  client_reference_id: string | null;
}

type ListCheckouts = (params: {
  status: 'complete'; created: DateRange; limit: number; starting_after?: string;
}) => PromiseLike<{ data: Checkout[]; has_more: boolean }>;

function stripeId(value: StripeId) {
  return typeof value === 'string' ? value : value?.id;
}

// This is an acquisition report. Renewals and refunds belong to the financial report.
export async function collectSalesOrigins(list: ListCheckouts, created: DateRange) {
  const sales: Array<{
    created: number; email: string | null; amount: number; subscriptionId: string; adId: string | null;
  }> = [];
  const sessions = new Set<string>();
  const subscriptions = new Set<string>();
  let cursor: string | undefined;
  let scanned = 0;
  while (scanned < sessionLimit) {
    const page = await list({
      status: 'complete', created, limit: Math.min(100, sessionLimit - scanned),
      ...(cursor ? { starting_after: cursor } : {}),
    });
    const next = page.data[page.data.length - 1]?.id;
    if (page.has_more && (!next || sessions.has(next))) throw new Error('stripe_invalid_cursor');
    scanned += page.data.length;
    for (const row of page.data) {
      if (sessions.has(row.id)) continue;
      sessions.add(row.id);
      const amount = row.amount_total;
      const subscriptionId = stripeId(row.subscription);
      if (row.livemode !== true || row.mode !== 'subscription' || row.status !== 'complete' ||
          row.payment_status !== 'paid' || row.currency !== 'brl' ||
          amount == null || !Number.isSafeInteger(amount) || amount <= 0 ||
          !subscriptionId || subscriptions.has(subscriptionId)) continue;
      subscriptions.add(subscriptionId);
      // The URL can be edited. This tag is a source hint only, never proof of identity.
      const adId = stripeId(row.payment_link) && typeof row.client_reference_id === 'string'
        ? /^meta_([1-9]\d{9,21})$/.exec(row.client_reference_id)?.[1] ?? null : null;
      sales.push({
        created: row.created, email: row.customer_details?.email ?? row.customer_email ?? null,
        amount, subscriptionId, adId,
      });
    }
    if (!page.has_more) return { sales, truncated: false };
    cursor = next;
  }
  return { sales, truncated: true };
}
