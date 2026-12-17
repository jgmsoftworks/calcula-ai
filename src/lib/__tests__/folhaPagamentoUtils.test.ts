import { describe, expect, it } from 'vitest';
import { calcularCustoTotalFuncionario, calcularCustoHoraFuncionario, calcularRubrica, validarProvisoes } from '../folhaPagamentoUtils';
import { calculateMarkupMultiplier, netProfitAtPrice } from '../markupMath';

const legado = { salario_base: 2000, adicional: 100, desconto: 50, fgts_percent: 8,
  inss_valor: 100, rat_percent: 1, ferias_percent: 15, ferias_valor: 300,
  horas_por_dia: 8, dias_por_semana: 5, semanas_por_mes: 4 };

describe('provisões separadas na folha', () => {
  it('preserva o custo de registro legado, sem ratear férias ou criar 13º', () => {
    expect(calcularCustoTotalFuncionario(legado)).toBe(2630);
    expect(calcularCustoTotalFuncionario({ ...legado, decimo_terceiro_percent: 0, decimo_terceiro_valor: 0 })).toBe(2630);
  });
  it('preserva total ao separar a mesma soma entre férias e 13º', () => {
    expect(calcularCustoTotalFuncionario({ ...legado, ferias_percent: 10, ferias_valor: 200, decimo_terceiro_percent: 5, decimo_terceiro_valor: 100 })).toBe(2630);
  });
  it('adiciona 13º uma vez, com percentual prevalecendo sobre o espelho em reais', () => {
    expect(calcularCustoTotalFuncionario({ ...legado, decimo_terceiro_percent: 5, decimo_terceiro_valor: 100 })).toBe(2730);
    expect(calcularCustoTotalFuncionario({ ...legado, decimo_terceiro_percent: 5, decimo_terceiro_valor: 999 })).toBe(2730);
  });
  it('usa valor fixo quando não há percentual e mantém zero em zero', () => {
    expect(calcularCustoTotalFuncionario({ salario_base: 0, decimo_terceiro_percent: 0, decimo_terceiro_valor: 0 })).toBe(0);
    expect(calcularCustoTotalFuncionario({ ...legado, decimo_terceiro_valor: 123.45 })).toBe(2753.45);
  });
  it('arredonda por rubrica e preserva centavos ao editar em reais', () => {
    expect(calcularRubrica(8.33, 0, 1234.56)).toBe(102.84);
    expect(calcularRubrica(100.01 / 3000 * 100, 100.01, 3000)).toBe(100.01);
  });
  it('propaga uma vez para custo-hora, mão de obra e custo indireto/markup', () => {
    const funcionario = { ...legado, decimo_terceiro_percent: 5, decimo_terceiro_valor: 100 };
    expect(calcularCustoHoraFuncionario(funcionario)).toBe(17.06);
    expect(calcularCustoHoraFuncionario(funcionario) * 2).toBe(34.12);
    const percentual = calcularCustoTotalFuncionario(funcionario) / 10000 * 100;
    expect(percentual).toBe(27.3);
    expect(calculateMarkupMultiplier(percentual)).toBeCloseTo(1.375515818);
    expect(netProfitAtPrice(100, 20, 0, percentual).lucroLiquido).toBe(52.7);
    expect(calcularCustoHoraFuncionario({ ...funcionario, horas_por_dia: 0 })).toBe(0);
  });
  it.each([-1, NaN, Infinity, -Infinity])('rejeita provisões inválidas: %s', value => {
    expect(validarProvisoes({ ferias_valor: value })).toBe(false);
    expect(validarProvisoes({ decimo_terceiro_percent: value })).toBe(false);
  });
  it('aceita rubricas ausentes e zero, sem percentual mínimo obrigatório', () => {
    expect(validarProvisoes({})).toBe(true);
    expect(validarProvisoes({ ferias_percent: 0, decimo_terceiro_valor: 0 })).toBe(true);
  });
});
