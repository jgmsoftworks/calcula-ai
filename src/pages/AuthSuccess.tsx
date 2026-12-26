import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock3, Mail, AlertCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { trackVerifiedPurchase } from '@/lib/funnel-analytics';
import { trackMetaPurchase, type PurchaseReceipt } from '@/lib/meta-purchase';
import { useCookieConsent } from '@/hooks/useCookieConsent';
import { useAuth } from '@/hooks/useAuth';
import { useQueryClient } from '@tanstack/react-query';
interface PaymentStatus {
  receipt?: PurchaseReceipt | null;
  status: 'pending' | 'approved' | 'trial' | 'failed';
  access_ready: boolean; email_sent: boolean; email_hint: string; needs_password_setup: boolean;
}
export default function AuthSuccess() {
  usePortugalTranslation();
  const { user } = useAuth();
  const { consent, openPreferences, rejectAll, saveCustom } = useCookieConsent();
  const retries = useRef(0);
  const request = useRef({ sequence: 0 });
  const userId = user?.id;
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const sessionId = params.get('session_id');
  const [result, setResult] = useState<PaymentStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const check = useCallback(async (background = false) => {
    if (!sessionId) { setLoading(false); setError('Este link não contém a confirmação da compra. Confira o e-mail usado no pagamento.'); return; }
    const current = ++request.current.sequence;
    setLoading(true); setError('');
    try {
      const { data, error: requestError } = await supabase.functions.invoke('process-stripe-payment', { body: { session_id: sessionId } });
      if (current !== request.current.sequence) return;
      if (requestError || data?.error || !data?.status) throw new Error('Não foi possível verificar o pagamento agora. Tente novamente em instantes.');
      setResult(data);
    } catch (err) { if (!background && current === request.current.sequence) setError(err instanceof Error ? err.message : 'Não foi possível verificar agora.'); }
    finally { if (current === request.current.sequence) setLoading(false); }
  }, [sessionId]);
  useEffect(() => {
    const pending = request.current;
    setResult(null);
    retries.current = 0;
    void check();
    return () => { pending.sequence++; };
  }, [check]);
  // The browser can return before the signed webhook or the mail transport finishes.
  useEffect(() => {
    if (!result || loading || error || retries.current >= 6 || result.status === 'failed' ||
        (result.status !== 'pending' && result.access_ready && result.email_sent)) return;
    const timer = window.setTimeout(() => {
      retries.current++;
      void check(true);
    }, Math.min(2000 * (retries.current + 1), 10000));
    return () => window.clearTimeout(timer);
  }, [check, result, loading, error]);
  const receipt = result?.status === 'approved' ? result.receipt : null;
  useEffect(() => {
    if (!receipt) return;
    if (consent?.analytics) trackVerifiedPurchase(receipt.eventId, receipt.cents);
    if (consent?.marketing) void trackMetaPurchase(receipt);
  }, [receipt, consent]);
  const approved = result?.status === 'approved' || result?.status === 'trial';
  useEffect(() => {
    if (approved && result?.access_ready && userId) {
      void queryClient.invalidateQueries({ queryKey: ['account-access', userId] });
      void queryClient.invalidateQueries({ queryKey: ['user-plan', userId] });
    }
  }, [approved, result?.access_ready, userId, queryClient]);
  const actionClass = 'w-full min-h-[48px] h-auto whitespace-normal px-3 py-3 text-base leading-snug';
  const firstAccess = approved && result?.email_sent && result.needs_password_setup;
  const title = result?.status === 'trial' ? 'Seu período de teste começou!' : approved ? 'Pagamento aprovado!' : result?.status === 'failed' ? 'Pagamento não confirmado' : 'Aguardando aprovação do pagamento';
  return <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted/30 to-background px-3 py-5">
    <Card className="w-full min-w-0 max-w-lg shadow-xl [overflow-wrap:anywhere]"><CardContent className="px-4 py-6 sm:p-8 space-y-4 text-center" aria-live="polite">
      <p className="font-bold text-xl text-primary">Calcula Aí</p>
      {loading && !result ? <><LoadingSpinner className="h-9 w-9 mx-auto" /><h1 className="text-xl font-semibold">Conferindo sua compra…</h1></> : <>
        {error ? <AlertCircle className="h-12 w-12 mx-auto text-amber-500" /> : approved ? <CheckCircle2 className="h-12 w-12 mx-auto text-green-600" /> : <Clock3 className="h-12 w-12 mx-auto text-primary" />}
        <h1 className="text-2xl font-bold text-balance">{error ? 'Vamos conferir sua compra' : title}</h1>
        {error ? <p>{error}</p> : <>
          {approved ? (!firstAccess && <p className="text-foreground/85">{result.access_ready ? 'Seu plano está vinculado à conta do e-mail usado na compra.' : 'Estamos preparando sua conta. Isso pode levar alguns instantes.'}</p>) : <p className="text-foreground/85">{result?.status === 'failed' ? 'Confira a forma de pagamento. Se você já foi cobrado, fale com nosso suporte.' : 'Assim que a aprovação chegar, vamos preparar seu acesso e avisar por e-mail. Você pode fechar esta página.'}</p>}
          {approved && result.email_sent && <div className="rounded-xl bg-muted p-4 space-y-2">
            <Mail aria-hidden="true" className="h-6 w-6 mx-auto" />
            <p>Enviamos as orientações para <strong>{result.email_hint}</strong>.</p>
            <p className="text-base text-foreground/80">Se não encontrar o e-mail, confira o spam e a aba Promoções.</p>
          </div>}
          {firstAccess && <section aria-label="Primeiro acesso" className="space-y-2 text-left">
            <h2 className="font-semibold text-lg">{localizeText('Como entrar pela primeira vez')}</h2>
            <p>{localizeText('Abra o e-mail da Calcula Aí. Entre com a senha temporária que recebeu e crie a sua. Se já fez a troca, use a senha nova.')}</p>
          </section>}
          {approved && !result?.email_sent && <p className="text-base text-foreground/80">O e-mail de acesso ainda está sendo preparado. Se demorar, fale com o suporte.</p>}
        </>}
        <div className="space-y-3">
          {approved && result?.access_ready && <Button className={actionClass} asChild><Link to={user ? '/' : '/auth?mode=login'}>Continuar na Calcula Aí</Link></Button>}
          {sessionId && <Button variant="outline" className={actionClass} disabled={loading} onClick={() => void check()}>{loading ? 'Verificando…' : 'Verificar novamente'}</Button>}
        </div>
      </>}
      <p className="text-base text-foreground/80">Se você já pagou, não é necessário comprar novamente.</p>
      {receipt && !consent && <aside aria-label="Medição opcional" className="space-y-2 rounded-xl bg-muted p-3 text-base">
        <p>Podemos informar à Meta o valor desta compra para medir nossos anúncios? A escolha é opcional e não afeta seu acesso.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" className={actionClass} onClick={() => void rejectAll()}>Recusar</Button>
          <Button variant="outline" className={actionClass} onClick={() => void saveCustom(false, true)}>Permitir medição</Button>
        </div>
      </aside>}
      {receipt && <button type="button" onClick={openPreferences} className="block mx-auto min-h-[44px] text-base underline">Preferências de cookies</button>}
      <a href="mailto:calculaai.adm@gmail.com" className="inline-block py-3 text-base underline">Preciso de ajuda com meu acesso</a>
    </CardContent></Card>
  </main>;
}
