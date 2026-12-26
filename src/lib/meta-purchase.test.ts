import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_DENY, CONSENT_STORAGE_KEY, persistConsent, getStoredConsent } from './consent';
import { trackMetaPurchase } from './meta-purchase';

const receipt = { eventId: 'a'.repeat(64), cents: 5988, currency: 'BRL' } as const;
const send = vi.fn(async (_url: URL, _init: RequestInit) => new Response(null, { status: 204 }));
const production = 'https://calculaaibr.com/auth/success?session_id=cs_live_private';
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  send.mockClear();
  vi.stubGlobal('window', { location: new URL(production) });
  vi.stubGlobal('fetch', send);
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); });

it('does not reuse a trial opt-in or override a refusal', async () => {
  persistConsent({ ...DEFAULT_DENY, version: '2.0.0', marketing: true });
  expect(getStoredConsent()).toBeNull();
  await trackMetaPurchase(receipt);
  persistConsent({ ...DEFAULT_DENY, version: '2.0.0' });
  expect(getStoredConsent()?.marketing).toBe(false);
  await trackMetaPurchase(receipt);
  persistConsent({ ...DEFAULT_DENY, analytics: true });
  await trackMetaPurchase(receipt);
  expect(send).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
  expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBeTruthy();
});
it('skips previews, invalid receipts and unrelated routes', async () => {
  persistConsent({ ...DEFAULT_DENY, marketing: true });
  await trackMetaPurchase({ ...receipt, cents: 0 });
  await trackMetaPurchase({ ...receipt, eventId: 'cs_live_private' });
  for (const href of ['https://preview.lovable.app/auth/success', 'https://calculaaibr.com/auth']) {
    vi.stubGlobal('window', { location: new URL(href) });
    await trackMetaPurchase(receipt);
  }
  expect(send).not.toHaveBeenCalled();
});
it('sends one real charge total with no checkout link, even on simultaneous checks', async () => {
  persistConsent({ ...DEFAULT_DENY, marketing: true });
  await Promise.all([trackMetaPurchase(receipt), trackMetaPurchase(receipt)]);
  await trackMetaPurchase(receipt);
  expect(send).toHaveBeenCalledTimes(1);
  const [url, options] = send.mock.calls[0];
  expect(url.origin).toBe('https://www.facebook.com');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    id: '2283285768777067', ev: 'Purchase', eid: receipt.eventId, dl: 'https://calculaaibr.com/auth/success',
    'cd[value]': '59.88', 'cd[currency]': 'BRL',
  });
  expect(options.referrerPolicy).toBe('no-referrer');
});
it('allows a failed request to retry while consent remains valid', async () => {
  persistConsent({ ...DEFAULT_DENY, marketing: true });
  send.mockRejectedValueOnce(new Error('blocked'));
  const sale = { ...receipt, eventId: 'b'.repeat(64) };
  await trackMetaPurchase(sale);
  expect(sessionStorage.length).toBe(0);
  await trackMetaPurchase(sale);
  expect(send).toHaveBeenCalledTimes(2);
});
