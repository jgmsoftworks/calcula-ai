import type { ReactNode } from 'react';
import { Check, Minus, PiggyBank } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatPreco, planPriceAvailable, precoDoPlano, type Plano, type Billing } from '@/hooks/usePlanos';
import { annualSaving, planBenefits } from './plan-presentation';
import './plans.css';

interface PlanCardProps {
  plano: Plano;
  billing: Billing;
  currentLabel?: string;
  children: ReactNode;
  publicOffer?: boolean;
}

export function PlanCard({ plano, billing, currentLabel, children, publicOffer }: PlanCardProps) {
  const { t } = useTranslation();
  const featured = plano.slug === 'professional';

  const saving = annualSaving(plano);
  const marketUnavailable =
    !planPriceAvailable(plano, billing) || (publicOffer && precoDoPlano(plano, billing) <= 0);
  const annualUnavailable =
    billing === 'yearly' && plano.preco_centavos > 0 && plano.preco_anual_centavos <= 0;
  const price = precoDoPlano(plano, billing);
  const benefits = planBenefits(plano).filter((item) => !/suporte/i.test(item.label));
  if (plano.slug !== 'lite')
    benefits.push({ label: featured ? 'Suporte pelo WhatsApp' : 'Suporte prioritário', included: true });
  return (
    <article
      data-plan={plano.slug}
      className={`plans-card ${featured ? 'plans-card-featured' : ''}`}
      aria-labelledby={`plan-${plano.slug}`}
      data-current={Boolean(currentLabel)}
    >
      <div className="plans-card-heading">
        <div className="plans-chef" aria-hidden="true" />
        {currentLabel && <span className="plans-current-tag">{currentLabel}</span>}
        <h3 id={`plan-${plano.slug}`}>{plano.nome_publico}</h3>
      </div>
      <div className="plans-price-block" aria-live="polite" aria-atomic="true">
        <div className="plans-price">
          {marketUnavailable ? (
            <strong className="text-xl">{t('regional.pricePending')}</strong>
          ) : annualUnavailable ? (
            <strong className="text-xl">Anual indisponível</strong>
          ) : (
            <>
              <strong key={billing}>
                {formatPreco(billing === 'yearly' ? Math.round(price / 12) : price, plano.moeda)}
              </strong>
              {price > 0 && <span>/mês</span>}
            </>
          )}
        </div>
        <p className="plans-price-note">
          {marketUnavailable
            ? t('regional.billingPending')
            : annualUnavailable
              ? 'Você pode escolher a cobrança mensal.'
              : billing === 'yearly' && price > 0
                ? `${formatPreco(price, plano.moeda)} cobrados por ano`
                : price > 0
                  ? 'Cobrança mensal.'
                  : 'Sem cobrança.'}
        </p>
        {saving > 0 && !annualUnavailable && !marketUnavailable && (
          <p className="plans-saving">
            <PiggyBank aria-hidden="true" size={27} />
            <span>
              {billing === 'yearly' ? 'Economia anual' : 'Economize no anual'}
              <strong>{formatPreco(saving, plano.moeda)}</strong>
            </span>
            <small>−{Math.floor((100 * saving) / (12 * plano.preco_centavos))}%</small>
          </p>
        )}
      </div>
      {children}
      <div className="plans-card-features">
        <ul className="plans-list">
          {benefits.map((benefit) => (
            <li
              key={benefit.label}
              className="flex items-start gap-2.5 text-sm leading-relaxed"
              data-included={benefit.included}
            >
              {benefit.included ? (
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Minus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{benefit.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
