import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCookieConsent } from '@/hooks/useCookieConsent';
import { trackNewTrial } from '@/lib/meta-trial';
import { useAuth } from '@/hooks/useAuth';
import { acquisitionDestination, consumeAcquisition, rememberAcquisition } from '@/lib/acquisition';
export function AcquisitionReturn() {
  const { user, loading } = useAuth();
  const { consent } = useCookieConsent();
  const userId = user?.id;
  useEffect(() => {
    if (!userId || !consent?.marketing) return;
    const deliver = () => { void trackNewTrial(userId); };
    deliver();
    const retry = window.setTimeout(deliver, 65_000);
    window.addEventListener('online', deliver);
    return () => {
      window.clearTimeout(retry);
      window.removeEventListener('online', deliver);
    };
  }, [userId, consent?.marketing]);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.pathname !== '/' || loading || !user) return;
    rememberAcquisition(location.search);
    const target = acquisitionDestination(location.search);
    consumeAcquisition();
    if (target !== '/') navigate(target, { replace: true });
  }, [user, loading, location.pathname, location.search, navigate]);
  return null;
}
