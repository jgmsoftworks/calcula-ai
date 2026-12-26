import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ requestAccess: vi.fn(), consumePdfExport: vi.fn(), from: vi.fn(), getUser: vi.fn(), save: vi.fn(), draw: vi.fn(), error: vi.fn(), success: vi.fn() }));
vi.mock('@/contexts/PlanLimitContext', () => ({ usePlanGate: () => ({ requestAccess: mocks.requestAccess, consumePdfExport: mocks.consumePdfExport }) }));
vi.mock('../useAuth', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from, auth: { getUser: mocks.getUser } } }));
vi.mock('sonner', () => ({ toast: { error: mocks.error, success: mocks.success } }));
vi.mock('jspdf', async importOriginal => {
  const actual = await importOriginal<typeof import('jspdf')>();
  return { ...actual, default: class extends actual.default {
    constructor(...args: ConstructorParameters<typeof actual.default>) {
      super(...args);
      const text = this.text.bind(this);
      this.text = (...params: Parameters<typeof this.text>) => {
        mocks.draw(this.getCurrentPageInfo().pageNumber, ...params);
        return text(...params);
      };
      this.save = mocks.save;
    }
  } };
});
import { useReceitas } from '../useReceitas';
import { useExportReceitaPDF } from '../useExportReceitaPDF';

let recipe: Record<string, unknown>;
let profile: Record<string, unknown>;
let steps: { descricao: string }[];
let stepsError: Error | null;
beforeEach(() => {
  recipe = { nome: 'Bolo', receita_ingredientes: [], receita_embalagens: [], receita_sub_receitas: [] };
  profile = {};
  steps = [];
  stepsError = null;
  vi.clearAllMocks(); mocks.requestAccess.mockResolvedValue(false); mocks.consumePdfExport.mockResolvedValue(true);
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'owner' } } });
  mocks.from.mockImplementation(table => {
    const data = table === 'receitas' ? recipe : table === 'profiles' ? profile : steps;
    const query = {
      select: () => query, eq: () => query,
      order: async () => ({ data, error: stepsError }),
      single: async () => ({ data, error: null }),
    };
    return query;
  });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No image in this test')));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('recipe plan enforcement', () => {
  it('stops creation and duplication before any database work', async () => {
    const { result } = renderHook(useReceitas);
    await act(async () => {
      expect(await result.current.createReceita({ nome: 'Sexta' })).toBeNull();
      expect(await result.current.duplicarReceita('original')).toBe(false);
    });
    expect(mocks.from).not.toHaveBeenCalled(); expect(mocks.error).not.toHaveBeenCalled();
  });
  it('blocks a PDF before loading its data and permits a later retry', async () => {
    const { result } = renderHook(useExportReceitaPDF);
    await act(async () => { await result.current.exportarReceitaPDF('recipe'); });
    expect(mocks.from).not.toHaveBeenCalled(); expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled(); expect(result.current.exporting).toBe(false);
    await act(async () => { await result.current.exportarReceitaPDF('recipe'); });
    expect(mocks.requestAccess).toHaveBeenCalledTimes(2);
  });
  it.each([false, true])('saves the prepared PDF only after final server authorization (%s)', async allowed => {
    mocks.requestAccess.mockResolvedValue(true); mocks.consumePdfExport.mockResolvedValue(allowed);
    const { result } = renderHook(useExportReceitaPDF);
    await act(async () => { await result.current.exportarReceitaPDF('recipe'); });
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.consumePdfExport).toHaveBeenCalledOnce();
    expect(mocks.save).toHaveBeenCalledTimes(allowed ? 1 : 0);
  });
});

describe('recipe PDF layout', () => {
  async function download() {
    mocks.requestAccess.mockResolvedValue(true);
    const { result } = renderHook(useExportReceitaPDF);
    await act(async () => { await result.current.exportarReceitaPDF('recipe'); });
    return mocks.draw.mock.calls.map(([, text]) => text);
  }

  it('prints quantities, units and valid storage only, without placeholders or private prices', async () => {
    profile = { nome_fantasia: 'Confeitaria da Praça e Empório do Café', cnpj_cpf: '00.000.000/0000-00', whatsapp: '1234' };
    Object.assign(recipe, {
      numero_sequencial: 445, imagem_url: 'broken.jpg', preco_venda: 997,
      rendimento_valor: 12, rendimento_unidade: 'Unidade (un)', peso_unitario: 100,
      tempo_preparo_total: 1, tempo_preparo_unidade: 'dias',
      conservacao: { ambiente: { temperatura: 0, tempo: 0 }, refrigerado: { temperatura: 0, tempo: 1, unidade: 'dias' } },
      receita_ingredientes: [{ quantidade: 3.125, produtos: { nome: 'Leite', unidade_uso: 'ml', unidade_compra: 'l' } }],
      receita_sub_receitas: [{ quantidade: 1, sub_receita: { nome: 'Massa', rendimento_unidade: 'k' } }],
      receita_embalagens: [{ quantidade: 6, produtos: { nome: 'Saco', unidade_compra: 'pct' } }],
    });
    steps = [{ descricao: 'Bata a massa.\r\nDeixe descansar.' }];
    const texts = await download();
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(texts).toEqual(expect.arrayContaining([
      'Confeitaria da Praça e Empório do Café', expect.stringContaining('CNPJ/CPF 00.000.000/0000-00'),
      '#445', '12 un', '100 g', '1 dia', 'Leite', 'ml', '3,125', '6,25', '9,375', 'Massa', 'kg', 'Saco', 'pct',
      'Bata a massa.', 'Deixe descansar.', 'Refrigerado', expect.stringMatching(/0 °C.*1 dia/), 'Página 1 de 1',
    ]));
    expect(texts.join(' ')).not.toMatch(/997|Sem imagem|Ambiente|Nome da Empresa/);
  });

  it('repeats table headers and preserves the end of long instructions on numbered pages', async () => {
    recipe.receita_ingredientes = Array.from({ length: 65 }, (_, i) => ({
      quantidade: 1, produtos: { nome: `Produto ${i + 1}`, unidade_uso: 'g' },
    }));
    steps = [{ descricao: 'Bata até obter um creme homogêneo.\n'.repeat(100) + 'Final da etapa.' }, { descricao: 'Embale.' }];
    const texts = await download();
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(texts.filter(text => text.startsWith('Produto '))).toHaveLength(65);
    expect(texts).toContain('Final da etapa.');
    expect(texts).toContain('Embale.');
    const pages = new Set(mocks.draw.mock.calls.map(([page]) => page));
    expect(pages.size).toBeGreaterThanOrEqual(4);
    for (const page of pages) {
      const local = mocks.draw.mock.calls.filter(([n]) => n === page).map(([, text]) => text);
      expect(local).toContain(`Página ${page} de ${pages.size}`);
      if (local.some(text => text.startsWith('Produto '))) expect(local).toContain('3×');
      if (local.includes('Bata até obter um creme homogêneo.')) expect(local).toContain('Modo de preparo');
    }
    expect(mocks.draw.mock.calls.every(([, , x, y]) => x >= 13 && x <= 197 && y >= 10 && y < 288)).toBe(true);
  });

  it('does not consume an export or save an incomplete sheet when step loading fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      stepsError = new Error('offline');
      await download();
      expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining('modo de preparo'));
      expect(mocks.consumePdfExport).not.toHaveBeenCalled();
      expect(mocks.save).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
