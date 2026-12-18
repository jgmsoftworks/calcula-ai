import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { trackFunnel } from '@/lib/funnel-analytics';
import { useState, useEffect } from 'react';
import { ArrowRight, Check, ChevronDown, Loader2, LockKeyhole, Minus, PiggyBank } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePlanLimits } from '@/hooks/usePlanLimits';
import { usePlanos, formatPreco, planPriceAvailable, precoDoPlano, type Plano, type Billing } from '@/hooks/usePlanos';
import { useStripe } from '@/hooks/useStripe';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from 'react-i18next';
import { planDisplayName } from '@/lib/plan-names';
import { annualSaving, comparisonRows, limitLabel, planBenefits } from '@/components/planos/plan-presentation';
import '@/components/planos/plans.css';

const Planos = () => {
  usePortugalTranslation();
  const { t } = useTranslation();
  const { currentPlan, loading, reloadPlan } = usePlanLimits();
  const access = useSubscriptionStatus();
  const manageSubscription = access.hasSubscription && access.status !== 'canceled';
  const { planos, loading: planosLoading, error: plansError, reload: reloadPlans } = usePlanos();
  const { createCheckout, openCustomerPortal, loading: stripeLoading } = useStripe();
  const { toast } = useToast();
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [billing, setBilling] = useState<Billing>('monthly');
  const busy = stripeLoading || processingPlan !== null;

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('success') === 'true') {
      toast({ title: t('plans.paymentSuccess'), description: t('plans.paymentSuccessDesc') });
      reloadPlan();
      window.history.replaceState({}, '', '/planos');
    }
    if (urlParams.get('canceled') === 'true') {
      toast({ title: t('plans.paymentCanceled'), description: t('plans.paymentCanceledDesc'), variant: 'destructive' });
      window.history.replaceState({}, '', '/planos');
    }
  }, [toast, reloadPlan, t]);

  useEffect(() => { trackFunnel('plans_view'); }, []);

  const handleSelectPlan = async (plano: Plano) => {
    if (!planPriceAvailable(plano, billing) && !manageSubscription) return;
    if (busy || access.loading || access.error) return;
    trackFunnel('plan_selected', { plan: plano.slug, billing, action: manageSubscription ? 'manage_subscription' : 'checkout' });
    setProcessingPlan(plano.slug);
    try {
      if (manageSubscription || precoDoPlano(plano, billing) === 0) {
        await openCustomerPortal();
      } else {
        const affiliateCode = new URLSearchParams(window.location.search).get('ref');
        await createCheckout(plano.slug, billing, affiliateCode || undefined);
      }
    } catch (error) {
      console.error('Erro ao processar plano:', error);
      toast({ title: t('plans.error'), description: t('plans.planChangeError'), variant: 'destructive' });
    } finally { setProcessingPlan(null); }
  };

  const currentName = planDisplayName(currentPlan);
  const accountKnown = !access.loading && !access.error;
  const maxSaving = Math.max(0, ...planos.map(plan =>
    planPriceAvailable(plan, 'yearly') && plan.preco_centavos > 0
      ? Math.floor(100 * annualSaving(plan) / (12 * plan.preco_centavos)) : 0));

  return (
    <div className="plans-page mx-auto w-full max-w-6xl pb-8">
      <header className="plans-heading">
        <div>
          <h1 className="font-display">Escolha seu <span>plano</span></h1>
          <p className="plans-intro">{manageSubscription
            ? 'Valores para novas assinaturas. Seu preço atual continua o mesmo se você mantiver o plano.'
            : 'Compare os recursos e escolha o que funciona para a sua cozinha.'}</p>
        </div>
        <aside className="plans-account" aria-label="Seu plano e acesso" data-compact={access.isTrial && !access.trialExpired}>
          {access.loading || loading ? <p role="status">Conferindo seu plano…</p> : access.error ? <>
            <p className="font-semibold">Não conseguimos conferir sua conta.</p>
            <Button variant="outline" size="sm" onClick={() => void access.refresh()}>Tentar novamente</Button>
          </> : <>
            <p className="plans-account-label">{access.isTrial ? 'Seu teste' : 'Seu plano atual'}</p>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <strong className="font-display text-xl">{currentName}</strong>
              {access.isTrial && <span className="plans-account-tag">{access.trialExpired ? 'Teste encerrado' : `${access.daysRemaining} ${access.daysRemaining === 1 ? 'dia restante' : 'dias restantes'}`}</span>}
            </div>
            {(access.trialExpired || access.isBlocked) && <p className="plans-account-description">Seus dados estão salvos.</p>}
            {manageSubscription && <button type="button" className="plans-text-link" onClick={() => void openCustomerPortal()} disabled={busy}>Gerenciar assinatura <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>}
          </>}
        </aside>
      </header>

      <section aria-labelledby="plans-options-title">
        <div className="plans-toolbar">
          <h2 id="plans-options-title" className="sr-only">Planos e períodos de cobrança</h2>
          <div className="plans-billing" role="group" aria-label="Período de cobrança">
            {(['monthly', 'yearly'] as Billing[]).map(option => <button key={option} type="button" aria-label={option === 'monthly' ? 'Cobrança mensal' : 'Cobrança anual'} aria-pressed={billing === option} onClick={() => setBilling(option)}>
              {option === 'monthly' ? 'Mensal' : 'Anual'}
              {option === 'yearly' && maxSaving > 0 && <span>Até {maxSaving}% a menos</span>}
            </button>)}
          </div>
        </div>

        {planosLoading ? <div role="status" className="plans-grid" aria-label={localizeText("Carregando planos")}>
          {[0, 1, 2].map(value => <div key={value} className="h-96 animate-pulse rounded-2xl border border-border bg-muted/40 motion-reduce:animate-none" />)}
          <span className="sr-only">{localizeText("Carregando planos…")}</span>
        </div> : plansError || planos.length === 0 ? <div role="alert" className="rounded-2xl border border-border bg-card p-8 text-center">
          <h3 className="font-semibold">Não foi possível carregar os planos agora.</h3><p className="mt-2 text-sm text-muted-foreground">Tente novamente para consultar os valores e continuar.</p>
          <Button variant="outline" className="mt-4" onClick={() => void reloadPlans()}>Carregar planos novamente</Button>
        </div> : <div className="plans-grid">
          {planos.map(plano => {
            const isCurrent = accountKnown && !loading && (!access.isBlocked || access.isTrial) && currentPlan === plano.slug;
            const featured = plano.slug === 'professional';

            const saving = annualSaving(plano);
            const marketUnavailable = !planPriceAvailable(plano, billing);
            const annualUnavailable = billing === 'yearly' && plano.preco_centavos > 0 && plano.preco_anual_centavos <= 0;
            const price = precoDoPlano(plano, billing);
            const benefits = planBenefits(plano).filter(item => !/suporte/i.test(item.label));
            if (plano.slug !== 'lite') benefits.push({ label: featured ? 'Suporte pelo WhatsApp' : 'Suporte prioritário', included: true });
            return <article data-plan={plano.slug} key={plano.id} className={`plans-card ${featured ? 'plans-card-featured' : ''}`} aria-labelledby={`plan-${plano.slug}`} data-current={isCurrent}>
              <div className="plans-card-heading">
                <div className="plans-chef" aria-hidden="true" />
                {isCurrent && <span className="plans-current-tag">{access.isTrial ? 'Seu plano no teste' : 'Seu plano atual'}</span>}
                <h3 id={`plan-${plano.slug}`}>{plano.nome_publico}</h3>
              </div>
              <div className="plans-price-block" aria-live="polite" aria-atomic="true">
                <div className="plans-price">{marketUnavailable ? <strong className="text-xl">{t('regional.pricePending')}</strong> : annualUnavailable ? <strong className="text-xl">Anual indisponível</strong> : <><strong key={billing}>{formatPreco(billing === 'yearly' ? Math.round(price / 12) : price, plano.moeda)}</strong>{price > 0 && <span>/mês</span>}</>}</div>
                <p className="plans-price-note">{marketUnavailable ? t('regional.billingPending') : annualUnavailable ? 'Você pode escolher a cobrança mensal.' : billing === 'yearly' && price > 0
                  ? `${formatPreco(price, plano.moeda)} cobrados por ano`
                  : price > 0 ? 'Cobrança mensal.' : 'Sem cobrança.'}</p>
                {saving > 0 && !annualUnavailable && !marketUnavailable && (
                  <p className="plans-saving">
                    <PiggyBank aria-hidden="true" size={27} />
                    <span>
                      {billing === 'yearly' ? 'Economia anual' : 'Economize no anual'}
                      <strong>{formatPreco(saving, plano.moeda)}</strong>
                    </span>
                    <small>−{Math.floor(100 * saving / (12 * plano.preco_centavos))}%</small>
                  </p>
                )}
              </div>
              <Button className="plans-select-button" onClick={() => void handleSelectPlan(plano)} disabled={busy || loading || access.loading || access.error || annualUnavailable || (marketUnavailable && !manageSubscription)} aria-busy={processingPlan === plano.slug}>
                {processingPlan === plano.slug ? <><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Abrindo…</>
                  : marketUnavailable && !manageSubscription ? t('regional.notAvailable') : annualUnavailable ? 'Indisponível no anual' : manageSubscription ? isCurrent ? 'Gerenciar meu plano' : 'Alterar assinatura'
                  : <>Escolher {plano.nome_publico}<ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
              </Button>
              <div className="plans-card-features">
                <ul className="plans-list">
                  {benefits.map(benefit => <li key={benefit.label} className="flex items-start gap-2.5 text-sm leading-relaxed" data-included={benefit.included}>
                    {benefit.included ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <Minus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span>{benefit.label}</span>
                  </li>)}
                </ul>
              </div>
            </article>;
          })}
        </div>}
        {manageSubscription && <p className="mt-4 text-center text-sm text-muted-foreground">Ao alterar sua assinatura, você escolhe o novo plano e confere os valores na próxima tela.</p>}
        <div className="plans-reassurance"><span><LockKeyhole className="h-4 w-4" aria-hidden="true" />Pagamento seguro</span><span>Mesma conta, dados preservados</span><span>{localizeText("Sem refazer seus cadastros")}</span></div>
      </section>

      {!planosLoading && !plansError && planos.length > 0 && <section className="plans-comparison" aria-labelledby="plans-comparison-title">
        <div className="plans-section-heading"><p className="plans-section-kicker">COMPARATIVO</p><h2 id="plans-comparison-title" className="font-display text-2xl font-bold">Compare os limites</h2></div>
        <div className="plans-table-scroll" role="region" aria-label="Comparação de recursos dos planos" tabIndex={0}>
          <table className="plans-table">
            <caption className="sr-only">{localizeText("Limites de receitas, matérias-primas, precificação, fichas técnicas e estoque por plano.")}</caption>
            <thead><tr><th scope="col">Na sua rotina</th>{planos.map(plano => <th scope="col" key={plano.id} data-featured={plano.slug === 'professional'}>{plano.nome_publico}</th>)}</tr></thead>
            <tbody>{comparisonRows.map(row => <tr key={row.key}><th scope="row">{row.label}{row.explanation && <span>{row.explanation}</span>}</th>{planos.map(plano => <td key={plano.id} data-featured={plano.slug === 'professional'}>{limitLabel(plano.limites?.[row.key])}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className="plans-table-hint">{localizeText("No celular, deslize a tabela para comparar todos os planos.")}</p>
      </section>}

      <section className="plans-faq" aria-labelledby="plans-faq-title">
        <div><h2 id="plans-faq-title" className="font-display text-2xl font-bold">Dúvidas frequentes</h2></div>
        <div>
          {[
            { question: 'O que acontece com minhas receitas quando eu assino?', answer: 'Você continua na mesma conta. Receitas, matérias-primas e histórico permanecem salvos. Os recursos do plano escolhido são liberados após a confirmação do pagamento.' },
            { question: 'Quando começa o acesso?', answer: 'Após a confirmação do pagamento pela Stripe. Se você já tem conta, entre com o mesmo e-mail e senha.' },
            { question: 'Qual é a diferença entre mensal e anual?', answer: 'No mensal, a cobrança é a cada mês. No anual, o valor total exibido é cobrado uma vez por ano. A economia mostrada compara o anual com 12 mensalidades do mesmo plano.' },
            { question: 'Posso mudar de plano depois?', answer: 'Sim. Com uma assinatura ativa, use “Gerenciar assinatura” para consultar as opções de mudança. Você confere os valores e as condições antes de confirmar.' },
          ].map(item => <details key={item.question}><summary>{item.question}<ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /></summary><p>{item.answer}</p></details>)}
        </div>
      </section>
    </div>
  );
};

export default Planos;
