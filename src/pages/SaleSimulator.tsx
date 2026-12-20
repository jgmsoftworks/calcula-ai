import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Calculator, RotateCcw } from 'lucide-react';
import { useBusinessRegion } from '@/contexts/BusinessRegionContext';

const fields = [
  ['revenue', 'Faturamento mensal', '30.000,00'],
  ['tax', 'Impostos no mês', '1.800,00'],
  ['payroll', 'Salários no mês', '6.000,00'],
  ['price', 'Preço de venda por unidade', '20,00'],
  ['cost', 'Ingredientes e embalagem por unidade (opcional)', '7,00'],
] as const;

function cents(value: string) {
  const raw = value.trim().replace(/[\s\u00a0]/g, '');
  if (!/^(?:\d{1,9}|\d{1,3}(?:\.\d{3}){1,2})(?:,\d{1,2})?$/.test(raw) && !/^\d{1,9}\.\d{1,2}$/.test(raw))
    return NaN;
  const normalized = /^\d+\.\d{1,2}$/.test(raw) ? raw : raw.replaceAll('.', '').replace(',', '.');
  return Math.round(Number(normalized) * 100);
}

export function SaleSimulator() {
  const { country } = useBusinessRegion();
  const pt = country === 'PT';
  const currency = pt ? '€' : 'R$';
  const format = new Intl.NumberFormat(pt ? 'pt-PT' : 'pt-BR', {
    style: 'currency',
    currency: pt ? 'EUR' : 'BRL',
  });
  const money = (value: number) => format.format(value / 100);
  const [sale, setSale] = useState<{
    price: number;
    tax: number;
    payroll: number;
    cost: number | null;
    balance: number;
  } | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values: number[] = [];
    for (const [key] of fields) {
      const input = event.currentTarget.elements.namedItem(key) as HTMLInputElement;
      const value = key === 'cost' && !input.value.trim() ? 0 : cents(input.value);
      const positive = key === 'revenue' || key === 'price';
      if (!Number.isFinite(value) || (positive && value === 0)) {
        input.setCustomValidity(
          positive ? 'Informe um valor maior que zero.' : 'Informe um valor válido, como 150,00 ou 0.',
        );
        input.reportValidity();
        return;
      }
      values.push(value);
    }
    const [revenue, taxes, salaries, price, unitCost] = values;
    const tax = Math.round((price * taxes) / revenue);
    const payroll = Math.round((price * salaries) / revenue);
    const cost = (event.currentTarget.elements.namedItem('cost') as HTMLInputElement).value.trim()
      ? unitCost
      : null;
    setSale({ price, tax, payroll, cost, balance: price - tax - payroll - unitCost });
    requestAnimationFrame(() => {
      summary.current?.focus({ preventScroll: true });
      summary.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  return (
    <section id="simulador" className="site-section site-example" aria-labelledby="sale-title">
      <div className="site-wrap site-pair">
        <div>
          <p className="site-label">Simulador</p>
          <h2 id="sale-title">
            Simule <span>sua venda.</span>
          </h2>
          <div ref={summary} tabIndex={-1} aria-live="polite" className="sale-summary">
            {sale ? (
              <div className="sale-breakdown">
                <dl>
                  <div>
                    <dt>Venda de 1 unidade</dt>
                    <dd>{money(sale.price)}</dd>
                  </div>
                  <div>
                    <dt>Impostos</dt>
                    <dd>− {money(sale.tax)}</dd>
                  </div>
                  <div>
                    <dt>Salários</dt>
                    <dd>− {money(sale.payroll)}</dd>
                  </div>
                  {sale.cost !== null && (
                    <div>
                      <dt>Ingredientes e embalagem</dt>
                      <dd>− {money(sale.cost)}</dd>
                    </div>
                  )}
                </dl>
                <div className="sale-total" data-negative={sale.balance < 0}>
                  <strong>{sale.balance < 0 ? 'Déficit por unidade' : 'Saldo por unidade'}</strong>
                  <output>{money(sale.balance)}</output>
                </div>
                <p>
                  Rateamos impostos e salários conforme a participação da venda no faturamento.{' '}
                  {sale.cost === null
                    ? 'Ainda faltam ingredientes, embalagem e demais despesas.'
                    : 'O saldo ainda não desconta as demais despesas.'}
                </p>
              </div>
            ) : (
              <>
                <p className="site-lead">
                  Veja quanto de cada venda vai para impostos e salários. Use os valores do mesmo mês e o
                  preço de uma unidade.
                </p>
                <div className="sale-hint">
                  <Calculator aria-hidden="true" size={22} /> O cálculo é feito aqui, sem enviar seus dados.
                </div>
              </>
            )}
          </div>
        </div>
        <form
          className="site-receipt"
          onSubmit={calculate}
          onInput={() => setSale(null)}
          onReset={() => setSale(null)}
          autoComplete="off"
        >
          {fields.map(([key, title, example]) => (
            <label key={key}>
              {title}
              <span>
                <b aria-hidden="true">{currency}</b>
                <input
                  type="text"
                  name={key}
                  inputMode="decimal"
                  placeholder={example}
                  required={key !== 'cost'}
                  maxLength={15}
                  onInput={(e) => e.currentTarget.setCustomValidity('')}
                  onBlur={(e) => {
                    const amount = cents(e.currentTarget.value);
                    if (Number.isFinite(amount))
                      e.currentTarget.value = (amount / 100).toLocaleString(pt ? 'pt-PT' : 'pt-BR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      });
                  }}
                />
              </span>
            </label>
          ))}
          <div className="sale-buttons">
            <button type="reset" aria-label="Limpar valores" title="Limpar valores">
              <RotateCcw size={18} />
            </button>
            <button type="submit" className="site-button">
              Concluir simulação <ArrowRight size={18} />
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
