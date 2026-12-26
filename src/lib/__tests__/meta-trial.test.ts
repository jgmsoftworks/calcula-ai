import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, consent } = vi.hoisted(() => ({ rpc: vi.fn(), consent: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('../consent', () => ({ getStoredConsent: consent }));
import { trackNewTrial, TRIAL_PIXEL } from '../meta-trial';

describe('Meta StartTrial', () => {
  const eventId = '9219cdd4-c9ce-4f98-85d2-c2b2d2e70da2';
  let pixels: URL[];
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.stubGlobal('window', { location: new URL('https://calculaaibr.com/?code=private'), setTimeout });
    pixels = [];
    vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
      pixels.push(url);
      return new Response(null, { status: 204 });
    }));
    consent.mockReturnValue({ marketing: true, version: '2.0.0' });
    rpc.mockResolvedValue({ data: eventId, error: null });
  });
  it('sends only a consented, server-provisioned trial, with a fixed public URL', async () => {
    await Promise.all([trackNewTrial('account'), trackNewTrial('account')]);
    expect(pixels).toHaveLength(1);
    expect(Object.fromEntries(pixels[0].searchParams)).toEqual({
      id: TRIAL_PIXEL, ev: 'StartTrial', eid: eventId, dl: 'https://calculaaibr.com/',
    });
    expect(fetch).toHaveBeenCalledWith(pixels[0], expect.objectContaining({
      mode: 'no-cors', credentials: 'include', referrerPolicy: 'origin', keepalive: true,
    }));
    expect(rpc).toHaveBeenLastCalledWith('meta_trial_delivery', { p_user: 'account', p_proof: null, p_received: eventId });
  });
  it('does not send a visit, an existing trial, or a preview event', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await trackNewTrial('existing');
    window.location.hostname = 'localhost';
    await trackNewTrial('preview');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(pixels).toHaveLength(0);
  });
  it('does not treat paid purchase consent as permission for StartTrial', async () => {
    consent.mockReturnValue({ marketing: true, version: '3.0.0' });
    await trackNewTrial('paid-buyer');
    expect(rpc).not.toHaveBeenCalled();
    expect(pixels).toHaveLength(0);
  });
  it('honors denial before and during the claim', async () => {
    consent.mockReturnValueOnce({ marketing: false });
    await trackNewTrial('denied');
    expect(rpc).not.toHaveBeenCalled();
    consent.mockReturnValueOnce({ marketing: true, version: '2.0.0' }).mockReturnValueOnce({ marketing: false });
    await trackNewTrial('revoked');
    expect(pixels).toHaveLength(0);
  });
  it('keeps a blocked event unacknowledged and never interrupts signup', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Request blocked')));
    await trackNewTrial('account', 'email-proof');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('meta_trial_delivery', { p_user: 'account', p_proof: 'email-proof', p_received: null });
  });
});

