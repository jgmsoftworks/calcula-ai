import { describe, expect, it } from 'vitest';
import {
  calculateMarkupMultiplier,
  isValidMarkupPercentageTotal,
  maxAllowedProfitPercentage,
  sumMarkupPercentages,
  recipeCmvLimits, recipeCmvStatus, sheetCmvPercent,
} from '../markupMath';

describe('markupMath', () => {
  it('permite totais abaixo de 100%', () => {
    const total = sumMarkupPercentages(20, 10, 5, 5, 30);
    expect(total).toBe(70);
    expect(isValidMarkupPercentageTotal(total)).toBe(true);
    expect(calculateMarkupMultiplier(total)).toBeCloseTo(3.3333333333);
  });

  it('permite 99,99% mas nunca 100%', () => {
    expect(isValidMarkupPercentageTotal(99.99)).toBe(true);
    expect(calculateMarkupMultiplier(99.99)).toBeCloseTo(10000);
  });

  it('bloqueia total igual a 100%', () => {
    expect(isValidMarkupPercentageTotal(100)).toBe(false);
    expect(calculateMarkupMultiplier(100)).toBeNull();
  });

  it('bloqueia total acima de 100%', () => {
    expect(isValidMarkupPercentageTotal(104.07)).toBe(false);
    expect(calculateMarkupMultiplier(104.07)).toBeNull();
  });

  it('calcula o lucro máximo mantendo o total abaixo de 100%', () => {
    expect(maxAllowedProfitPercentage(94.07)).toBe(5.92);
    expect(maxAllowedProfitPercentage(30)).toBe(69.99);
    expect(maxAllowedProfitPercentage(100)).toBe(0);
  });
});

describe('CMV limits at a real selling price', () => {
  const markup = { tipo: 'normal', margem_lucro: 7 };
  const config = { gastoSobreFaturamento: 39.97, impostos: 3.95, taxas: 3.89, outros: 3.86, valorEmReal: 0 };
  it('separates the margin target from break-even and uses the persisted desired profit', () => {
    const limits = recipeCmvLimits(markup, config, 10)!;
    expect(limits.target).toBeCloseTo(41.33);
    expect(limits.breakEven).toBeCloseTo(48.33);
    expect(sheetCmvPercent(2.04, 10)).toBe(20.4);
    expect(recipeCmvStatus(2.04, 10, limits)).toBe('on-target');
    expect(recipeCmvStatus(4.5, 10, limits)).toBe('below-target');
    expect(recipeCmvStatus(4.833, 10, limits)).toBe('break-even');
    expect(recipeCmvStatus(4.834, 10, limits)).toBe('loss');
    expect(recipeCmvStatus(10.01, 10, null)).toBe('loss');
  });
  it('does not claim a CMV above 100% when the selling price is missing', () => {
    expect(sheetCmvPercent(2.04, 0)).toBeNull();
    expect(recipeCmvStatus(2.04, 0, recipeCmvLimits(markup, config, 0))).toBe('no-price');
    expect(recipeCmvLimits(markup, config, 0)?.target).toBeCloseTo(41.33);
  });
  it('subtracts fixed fees at the actual price, and does not invent limits without pricing/configuration', () => {
    const fixed = { ...config, valorEmReal: 1, lucroDesejado: 10 };
    expect(recipeCmvLimits(markup, fixed, 10)?.target).toBeCloseTo(28.33);
    expect(recipeCmvLimits(markup, fixed, 10)?.breakEven).toBeCloseTo(38.33);
    expect(recipeCmvLimits(markup, fixed, 0)).toBeNull();
    expect(recipeCmvLimits(markup, null, 10)).toBeNull();
    expect(recipeCmvLimits({ tipo: 'sub_receita' }, config, 10)).toBeNull();
  });
});
