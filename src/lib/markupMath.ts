import type { Markup, MarkupDetalhado } from '@/types/configurations';

export const MARKUP_PERCENTAGE_LIMIT = 100;

export function sumMarkupPercentages(
  ...values: Array<number | null | undefined>
): number {
  return values.reduce((total, value) => {
    const numeric = Number(value ?? 0);
    return total + (Number.isFinite(numeric) ? numeric : 0);
  }, 0);
}

export function isValidMarkupPercentageTotal(total: number): boolean {
  return Number.isFinite(total) && total >= 0 && total < MARKUP_PERCENTAGE_LIMIT;
}

export function calculateMarkupMultiplier(total: number): number | null {
  if (!isValidMarkupPercentageTotal(total)) return null;
  if (total === 0) return 1;
  return MARKUP_PERCENTAGE_LIMIT / (MARKUP_PERCENTAGE_LIMIT - total);
}

export function maxAllowedProfitPercentage(costPercentagesTotal: number): number {
  if (!Number.isFinite(costPercentagesTotal) || costPercentagesTotal >= MARKUP_PERCENTAGE_LIMIT) {
    return 0;
  }

  const available = MARKUP_PERCENTAGE_LIMIT - 0.01 - costPercentagesTotal;
  return Math.max(0, Number(available.toFixed(2)));
}

export function markupIndirectPercent(markup: Pick<Markup, 'gasto_sobre_faturamento' | 'encargos_sobre_venda'>, details?: MarkupDetalhado | null) {
  if (!details) return sumMarkupPercentages(markup.gasto_sobre_faturamento, markup.encargos_sobre_venda);
  return sumMarkupPercentages(details.gastoSobreFaturamento, details.impostos, details.taxas, details.comissoes, details.outros);
}

export function sheetBaseCost(batchCost: number, yieldAmount: number | null | undefined, preparation: boolean) {
  return !preparation && yieldAmount && yieldAmount > 0 ? batchCost / yieldAmount : batchCost;
}

export function sheetCmvPercent(unitCost: number, price: number) {
  if (!(price > 0)) return null;
  const percent = unitCost / price * 100;
  return Number.isFinite(percent) ? Number(percent.toFixed(1)) : null;
}

// The pricing sheet displays net margin to one decimal using Intl rounding.
const sheetMarginFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, useGrouping: false });

export function meanSheetPercent(values: (number | null)[]) {
  let total = 0;
  let count = 0;
  for (const value of values) {
    if (value === null || !Number.isFinite(value)) continue;
    total += value;
    count++;
  }
  return { average: count ? total / count : null, count };
}

/** Net profit per unit at the entered selling price. The desired margin is a target, never a cost. */
export function netProfitAtPrice(price: number, unitCost: number, fixedFee: number, indirectPercent: number) {
  const custosDiretos = unitCost + fixedFee;
  const custosIndiretos = price * (indirectPercent / 100);
  const lucroLiquido = price - custosDiretos - custosIndiretos;
  const margemLiquida = price > 0 ? (lucroLiquido / price) * 100 : 0;
  return { custosDiretos, custosIndiretos, lucroLiquido, margemLiquida, displayedMargin: Number(sheetMarginFormat.format(margemLiquida)) };
}

/** Limits at the actual selling price. Fixed fees consume part of revenue as well. */
export function recipeCmvLimits(
  markup: { tipo?: string; margem_lucro?: number | null } | null | undefined,
  details: MarkupDetalhado | null | undefined,
  price: number,
) {
  // A preparation is not sold; without detailed configuration the fixed fee is unknown.
  if (!markup || markup.tipo === 'sub_receita' || !details) return null;
  const desired = details.lucroDesejado ?? markup.margem_lucro;
  const fee = details.valorEmReal ?? 0;
  const values = [details.gastoSobreFaturamento ?? 0, details.impostos ?? 0,
    details.taxas ?? 0, details.comissoes ?? 0, details.outros ?? 0, fee];
  if (desired == null || !Number.isFinite(Number(desired)) || Number(desired) < 0
    || values.some(value => !Number.isFinite(Number(value)) || Number(value) < 0)) return null;
  if (fee > 0 && !(price > 0)) return null;
  const indirect = sumMarkupPercentages(...values.slice(0, 5));
  const breakEven = 100 - indirect - (fee > 0 ? fee / price * 100 : 0);
  return { target: breakEven - Number(desired), breakEven };
}

export function recipeCmvStatus(unitCost: number, price: number, limits: ReturnType<typeof recipeCmvLimits>) {
  if (!(price > 0)) return 'no-price' as const;
  const actual = unitCost / price * 100;
  if (!Number.isFinite(actual)) return 'unknown' as const;
  // Compare the unrounded ratio; the visible CMV is rounded only for display.
  const tolerance = 1e-8;
  if (actual > 100 + tolerance || (limits && actual > limits.breakEven + tolerance)) return 'loss' as const;
  if (!limits) return 'unknown' as const;
  if (Math.abs(actual - limits.breakEven) <= tolerance) return 'break-even' as const;
  if (actual > limits.target + tolerance) return 'below-target' as const;
  return 'on-target' as const;
}
