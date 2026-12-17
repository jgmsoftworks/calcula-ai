import type { MarkupDetalhado } from '@/types/configurations';
import { cn } from '@/lib/utils';
import { recipeCmvLimits, recipeCmvStatus, sheetCmvPercent } from '@/lib/markupMath';
import { localizeText } from '@/i18n/localizeText';

interface CmvProps {
  cost: number;
  price: number;
  markup?: { tipo?: string; margem_lucro?: number | null } | null;
  details?: MarkupDetalhado | null;
  loading?: boolean;
  valueClassName?: string;
}

const percent = (value: number, digits: number) => `${value.toFixed(digits).replace('.', ',')}%`;
const colors = {
  'no-price': 'text-muted-foreground',
  'unknown': 'text-muted-foreground',
  'loss': 'text-destructive',
  'break-even': 'text-amber-600 dark:text-amber-400',
  'below-target': 'text-amber-600 dark:text-amber-400',
  'on-target': 'text-emerald-600 dark:text-emerald-400',
};
const labels = {
  'no-price': 'Sem preço definido',
  'unknown': 'Limite indisponível',
  'loss': 'Prejuízo',
  'break-even': 'Sem lucro',
  'below-target': 'Abaixo do lucro desejado',
  'on-target': 'Meta atingida',
};

export function RecipeCmvValue({ cost, price, markup, details, loading, valueClassName }: CmvProps) {
  const sub = markup?.tipo === 'sub_receita';
  const cmv = sub ? null : sheetCmvPercent(cost, price);
  const status = recipeCmvStatus(cost, price, recipeCmvLimits(markup, details, price));
  return (
    <>
      <div className={cn(valueClassName, sub ? 'text-muted-foreground' : colors[status])}>{cmv === null ? '—' : percent(cmv, 1)}</div>
      {!sub && <p className="mt-0.5 text-xs text-muted-foreground">{localizeText(loading && status === 'unknown' ? 'Calculando limite…' : labels[status])}</p>}
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">Não se aplica</p>}
    </>
  );
}

export function RecipeCmvLimit({ price, markup, details, loading, valueClassName }: CmvProps) {
  const sub = markup?.tipo === 'sub_receita';
  const limits = recipeCmvLimits(markup, details, price);
  const message = sub ? 'Não se aplica' : loading ? 'Calculando limite…' :
    (details?.valorEmReal ?? 0) > 0 && !(price > 0) ? 'Defina o preço para considerar taxa fixa' :
    'Configuração indisponível';
  return (
    <>
      <div className={cn(valueClassName, limits ? limits.target < 0 ? 'text-destructive' : 'text-primary' : 'text-muted-foreground')}>
        {limits ? percent(limits.target, 2) : '—'}
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {limits ? `Equilíbrio: ${percent(limits.breakEven, 2)}` : localizeText(message)}
      </p>
    </>
  );
}

/** Compact list indicator: the target is visible in the editor, not a second column. */
export function RecipeCmvCompact({ cost, price, markup, details, loading, valueClassName }: CmvProps) {
  const sub = markup?.tipo === 'sub_receita';
  const actual = sub ? null : sheetCmvPercent(cost, price);
  const limits = recipeCmvLimits(markup, details, price);
  const status = recipeCmvStatus(cost, price, limits);
  const overLimit = Boolean(!sub && actual !== null && (status === 'loss' || status === 'below-target' ||
    (status === 'break-even' && limits && limits.target < limits.breakEven)));
  const hint = sub ? 'Não se aplica' : loading && status === 'unknown' ? 'Calculando limite…' : labels[status];
  const warning = sub ? null : status === 'loss' ? 'Prejuízo' : status === 'break-even' ? 'Sem lucro' :
    status === 'below-target' ? 'Abaixo da meta' : status === 'no-price' ? 'Sem preço definido' :
    status === 'unknown' ? (loading ? 'Calculando…' : 'Limite indisponível') : null;
  return (
    <div title={localizeText(hint)} data-cmv-status={sub ? 'not-applicable' : status}>
      <div className={cn(valueClassName, actual === null || status === 'unknown' ? 'text-muted-foreground' : overLimit ? 'text-destructive' : 'text-foreground')}>
        {actual === null ? '—' : percent(actual, 1)}
      </div>
      {warning && <p className={cn('text-[11px] leading-tight', overLimit ? 'text-destructive' : 'text-muted-foreground')}>{localizeText(warning)}</p>}
    </div>
  );
}
