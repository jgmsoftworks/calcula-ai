import { expect, it, vi } from 'vitest';
import { collectSalesOrigins, salesPeriod } from '../../supabase/functions/_shared/salesOrigins';

const period = salesPeriod('2026-12-01', '2026-12-31')!;
const checkout = {
  id: 'cs_live_fixture', livemode: true, mode: 'subscription', created: period.gte,
  status: 'complete', payment_status: 'paid', currency: 'brl', amount_total: 5988,
  customer_details: { email: 'sales@example.invalid' }, customer_email: null,
  subscription: 'sub_fixture', payment_link: 'plink_fixture', client_reference_id: 'meta_12345678901234567890',
};

it('uses inclusive Brasília dates and rejects invalid or oversized periods', () => {
  expect(period).toEqual({
    gte: Date.parse('2026-12-01T03:00:00Z') / 1000, lt: Date.parse('2027-01-01T03:00:00Z') / 1000,
  });
  expect(salesPeriod('2024-02-29', '2024-02-29')?.lt).toBe(Date.parse('2024-03-01T03:00:00Z') / 1000);
  expect(salesPeriod('2026-12-01', '2027-01-01')).toBeNull();
  expect(salesPeriod('2026-12-25', '2026-12-24')).toBeNull();
  for (const bad of [null, undefined, {}, '2026-02-29', '2026-04-31', '2026-1-01', '2026-04-01T01:00:00Z']) {
    expect(salesPeriod(bad, bad)).toBeNull();
  }
});

it('reads subsequent pages using the final raw row and counts each paid subscription once', async () => {
  const first = { ...checkout, id: 'cs_live_one', subscription: 'sub_one', payment_link: { id: 'plink_one' } };
  const skipped = { ...checkout, id: 'cs_live_skipped', payment_status: 'unpaid' };
  const second = { ...checkout, subscription: { id: checkout.subscription }, customer_details: null,
    customer_email: 'other@example.invalid', client_reference_id: 'meta_1234567890' };
  const list = vi.fn().mockResolvedValueOnce({ data: [first, skipped], has_more: true })
    .mockResolvedValueOnce({ data: [first, second, { ...first, id: 'cs_live_dupe' }], has_more: false });
  const result = await collectSalesOrigins(list, period);
  expect(list).toHaveBeenNthCalledWith(1, { status: 'complete', created: period, limit: 100 });
  expect(list).toHaveBeenNthCalledWith(2, {
    status: 'complete', created: period, limit: 100, starting_after: skipped.id,
  });
  expect(result).toEqual({ sales: [
    { created: period.gte, email: 'sales@example.invalid', amount: 5988, subscriptionId: 'sub_one', adId: '12345678901234567890' },
    { created: period.gte, email: 'other@example.invalid', amount: 5988, subscriptionId: 'sub_fixture', adId: '1234567890' },
  ], truncated: false });
  expect(JSON.stringify(result)).not.toMatch(/cs_live|meta_|plink_/);
});

it('shows unattributed sales without leaking unexpected references, including non-link checkouts', async () => {
  for (const patch of [
    { payment_link: null }, { payment_link: '' },
    ...[null, 'meta_0123456789', 'meta_123456789', 'meta_12345678901234567890123',
      'malicious@example.invalid', 'meta_1234567890?', 'meta_1234567890\n'].map(client_reference_id => ({ client_reference_id })),
  ]) {
    const row = { ...checkout, ...patch, customer_details: null };
    const result = await collectSalesOrigins(async () => ({ data: [row], has_more: false }), period);
    expect(result.sales).toEqual([{ created: period.gte, email: null, subscriptionId: 'sub_fixture', amount: 5988, adId: null }]);
  }
});

it('excludes unpaid, zero-value, test, wrong-currency and non-subscription sessions', async () => {
  const data = [
    { amount_total: 0 }, { amount_total: -100 }, { amount_total: 1.5 }, { amount_total: null },
    { mode: 'payment' }, { subscription: null }, { currency: 'usd' }, { status: 'open' },
    { payment_status: 'no_payment_required' }, { payment_status: 'unpaid' }, { livemode: false },
  ].map((patch, i) => ({ ...checkout, id: 'cs_' + i, subscription: 'sub_' + i, ...patch }));
  expect(await collectSalesOrigins(async () => ({ data, has_more: false }), period))
    .toEqual({ sales: [], truncated: false });
});

it('warns only if more than 1,000 complete sessions remain to be reconciled', async () => {
  for (const more of [true, false]) {
    let page = 0;
    const result = await collectSalesOrigins(async () => {
      page++;
      const data = Array.from({ length: 100 }, (_, i) => ({
        ...checkout, id: 'cs_' + page + '_' + i, subscription: 'sub_' + page + '_' + i,
      }));
      return { data, has_more: page < 10 || more };
    }, period);
    expect(page).toBe(10);
    expect(result.sales).toHaveLength(1000);
    expect(result.truncated).toBe(more);
  }
});

it('does not silently publish partial data on Stripe errors or a stuck cursor', async () => {
  await expect(collectSalesOrigins(async () => ({ data: [checkout], has_more: true }), period))
    .rejects.toThrow('stripe_invalid_cursor');
  await expect(collectSalesOrigins(async () => { throw new Error('unavailable'); }, period))
    .rejects.toThrow('unavailable');
});
