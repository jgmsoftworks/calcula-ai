import { getStoredConsent } from './consent';

export interface PurchaseReceipt {
  eventId: string;
  cents: number;
  currency: 'BRL';
}

const sending = new Set<string>();
const sent = new Set<string>();
const PIXEL = '2283285768777067';

export async function trackMetaPurchase(receipt: PurchaseReceipt) {
  if (typeof window === 'undefined' ||
      !['https://calculaaibr.com', 'https://www.calculaaibr.com'].includes(window.location.origin) ||
      window.location.pathname !== '/auth/success' || getStoredConsent()?.marketing !== true ||
      !/^[a-f0-9]{64}$/.test(receipt.eventId) || receipt.currency !== 'BRL' ||
      !Number.isSafeInteger(receipt.cents) || receipt.cents <= 0) return;

  const id = receipt.eventId;
  if (sending.has(id) || sent.has(id)) return;
  const key = 'calculaai_meta_purchase_' + id;
  try { if (sessionStorage.getItem(key)) return; } catch { /* optional storage */ }
  sending.add(id);
  try {
    // Use the existing pixel transport without giving a third-party script access to the return URL.
    const url = new URL('https://www.facebook.com/tr/');
    url.search = new URLSearchParams({
      id: PIXEL, ev: 'Purchase', eid: id, dl: 'https://calculaaibr.com/auth/success',
      'cd[value]': (receipt.cents / 100).toFixed(2), 'cd[currency]': receipt.currency,
    }).toString();
    await fetch(url, {
      mode: 'no-cors', keepalive: true, credentials: 'include', referrerPolicy: 'no-referrer',
      cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    sent.add(id);
    try { sessionStorage.setItem(key, '1'); } catch { /* optional storage */ }
  } catch {
    // A blocked request must never interrupt account access. A later status check can retry.
  } finally {
    sending.delete(id);
  }
}
