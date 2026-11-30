import { supabase } from '@/integrations/supabase/client';
import { getStoredConsent } from './consent';

export const TRIAL_PIXEL = '2283285768777067';
type TrialRpc = {
  rpc(name: 'meta_trial_delivery', args: {
    p_user: string; p_proof: string | null; p_received: string | null;
  }): PromiseLike<{ data: string | null; error: unknown }>;
};
const trialDb = supabase as unknown as TrialRpc;
const inFlight = new Map<string, Promise<void>>();

export function canTrackTrial() {
  return ['calculaaibr.com', 'www.calculaaibr.com'].includes(window.location.hostname)
    && getStoredConsent()?.marketing === true;
}

// The image transport keeps third-party JavaScript out of the authenticated app.
// Send a fixed public URL instead of the current URL (OAuth can put tokens in it).
export function sendTrialPixel(eventId: string): Promise<boolean> {
  return new Promise(resolve => {
    const pixel = new Image();
    const url = new URL('https://www.facebook.com/tr/');
    url.search = new URLSearchParams({
      id: TRIAL_PIXEL, ev: 'StartTrial', eid: eventId, dl: 'https://calculaaibr.com/', noscript: '1',
    }).toString();
    pixel.referrerPolicy = 'no-referrer';
    const finish = (ok: boolean) => {
      clearTimeout(timeout);
      pixel.onload = pixel.onerror = null;
      resolve(ok);
    };
    const timeout = window.setTimeout(() => finish(false), 10000);
    pixel.onload = () => finish(true);
    pixel.onerror = () => finish(false);
    pixel.src = url.href;
  });
}

async function deliver(userId: string, proof: string | null) {
  const call = (received: string | null) => trialDb.rpc('meta_trial_delivery', {
    p_user: userId, p_proof: proof, p_received: received,
  });
  const { data: eventId, error } = await call(null);
  if (error || !eventId || !canTrackTrial()) return;
  if (await sendTrialPixel(eventId)) await call(eventId);
}

export function trackNewTrial(userId: string, proof: string | null = null): Promise<void> {
  if (!canTrackTrial()) return Promise.resolve();
  // Auth listeners and the email signup response can arrive in either order.
  const key = proof ?? userId;
  const existing = inFlight.get(key);
  if (existing) return existing;
  const task = deliver(userId, proof).catch(() => {}).finally(() => inFlight.delete(key));
  inFlight.set(key, task);
  return task;
}
