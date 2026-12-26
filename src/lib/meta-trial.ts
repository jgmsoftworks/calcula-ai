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
  const prior = getStoredConsent();
  return ['calculaaibr.com', 'www.calculaaibr.com'].includes(window.location.hostname)
    && prior?.version === '2.0.0' && prior.marketing === true;
}

// Meta can complete the tracking request with an empty response. An image
// decoder treats that as an error even when the network request succeeded.
export async function sendTrialPixel(eventId: string): Promise<boolean> {
  const url = new URL('https://www.facebook.com/tr/');
  url.search = new URLSearchParams({
    id: TRIAL_PIXEL, ev: 'StartTrial', eid: eventId, dl: 'https://calculaaibr.com/',
  }).toString();
  try {
    // Only disclose the origin. The actual page URL may contain OAuth parameters.
    await fetch(url, {
      mode: 'no-cors', credentials: 'include', referrerPolicy: 'origin',
      cache: 'no-store', keepalive: true, signal: AbortSignal.timeout(10_000),
    });
    return true;
  } catch {
    return false;
  }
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

