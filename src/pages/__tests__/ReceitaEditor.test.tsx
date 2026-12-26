import type { ReceitaFormData, AlterarReceitaForm } from '@/types/receitas';
import { PlanLimitProvider } from '@/contexts/PlanLimitProvider';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import ReceitaEditor from '../ReceitaEditor';
import Receitas from '../Receitas';
import type { ReceitaCompleta } from '@/types/receitas';

const mocks = vi.hoisted(() => ({
  checkLimit: vi.fn(),
  user: { id: 'owner' },
  fetchReceitasPage: vi.fn(),
  fetchTodasReceitas: vi.fn(),
  fetchReceitaCompleta: vi.fn(),
  fetchTiposProduto: vi.fn(),
  saveReceitaCompleta: vi.fn(),
  from: vi.fn(),
}));

vi.mock('@/lib/receitasData', () => ({ fetchReceitasPage: mocks.fetchReceitasPage, fetchTodasReceitas: mocks.fetchTodasReceitas, RECEITAS_PAGE_SIZE: 24,
  receitasListQueryOptions: (owner: string, filters: unknown, page: number) => ({
    queryKey: ['receitas-lista', owner, filters, page],
    queryFn: ({signal}: {signal: AbortSignal}) => mocks.fetchReceitasPage(owner, filters, page, 24, signal),
    staleTime: 5_000, retry: false,
  }),
  receitaEditorQueryOptions: (owner: string, id: string) => ({
    queryKey: ['receita-editor', owner, id], staleTime: 5000, gcTime: 30000, retry: false,
    queryFn: async () => {
      const result = await mocks.fetchReceitaCompleta(id);
      if (!result) throw new Error('Receita indisponível');
      return result;
    },
  }),
}));
vi.mock('@/hooks/usePlanLimits', () => ({ usePlanLimits: () => ({ checkLimit: mocks.checkLimit }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/hooks/useReceitas', () => ({ useReceitas: () => ({ ...mocks, loading: false }) }));
// Keep these tests focused on route changes, hydration and save/return behavior.
// Individual tab widgets do not need to be mounted to exercise the editor lifecycle.
vi.mock('@/components/receitas/GeralTab', () => ({
  GeralTab: ({ formData, onFormChange, onUpdate }: { formData: { nome: string }; onFormChange: (field: string, value: string) => void; onUpdate: () => void }) => (
    <>
      <label>Nome da Receita *<input value={formData.nome} onChange={event => onFormChange('nome', event.target.value)} /></label>
      <button onClick={onUpdate}>Confirmar foto</button>
    </>
  ),
}));
vi.mock('@/components/receitas/IngredientesTab', () => ({
  IngredientesTab: ({ tempIngredientes }: { tempIngredientes: ReceitaCompleta['ingredientes'] }) => (
    <div>{tempIngredientes.map(item => <span key={item.id}>{item.produto?.nome}</span>)}</div>
  ),
}));
vi.mock('@/components/receitas/SubReceitasTab', () => ({ SubReceitasTab: () => <div>Sub-receitas</div> }));
vi.mock('@/components/receitas/EmbalagensTa', () => ({ EmbalagensTa: () => <div>Embalagens</div> }));
vi.mock('@/components/receitas/ProjecaoTab', () => ({ ProjecaoTab: ({formData,onFormChange}: {formData:ReceitaFormData;onFormChange:AlterarReceitaForm}) => <label>Tipo de Produto<select value={formData.tipo_produto_id || ''} onChange={e=>onFormChange('tipo_produto_id',e.target.value)}><option value="">Selecione</option><option value="type">Bolo</option></select></label> }));
vi.mock('@/components/receitas/PrecificacaoTab', () => ({ PrecificacaoTab: ({formData,onFormChange}: { formData: ReceitaFormData; onFormChange: AlterarReceitaForm }) => <label>Markup<select value={formData.markup_id || ''} onChange={e=>onFormChange('markup_id',e.target.value)}><option value="">Selecione</option><option value="markup">Normal</option></select></label> }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => ({
    'receitas.newRecipe': 'Nova Receita', 'receitas.searchRecipe': 'Buscar receita',
  }[key] || key) }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: mocks.from,
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));

const recipe: ReceitaCompleta = {
  id: 'recipe-1', user_id: 'owner', numero_sequencial: 1, nome: 'Bolo de teste',
  tipo_produto_id: 'type', tipo_produto: { id: 'type', nome: 'Bolo' },
  rendimento_valor: 10, rendimento_unidade: 'un', tempo_preparo_total: 30,
  tempo_preparo_mao_obra: 0, conservacao: null, observacoes: null, imagem_url: null,
  markup_id: 'markup', preco_venda: 40, status: 'finalizada', peso_unitario: 100,
  created_at: '', updated_at: '', embalagens: [], sub_receitas: [], passos: [], mao_obra: [],
  ingredientes: [{ id: 'ingredient-1', receita_id: 'recipe-1', produto_id: 'flour', quantidade: 250,
    produto: { id: 'flour', nome: 'Farinha de teste', marcas: null, custo_unitario: 8,
      unidade_compra: 'kg', unidade_uso: 'g', fator_conversao: 1000 } }],
};

function Location() {
  const location = useLocation();
  return <output aria-label="Endereço atual">{location.pathname}{location.search}</output>;
}

function openPage(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[path]}>
          <PlanLimitProvider><Location />
          <Routes>
            <Route path="/planos" element={<h1>Conheça nossos planos</h1>} />
            <Route path="/receitas" element={<Receitas />} />
            <Route path="/receitas/nova" element={<ReceitaEditor />} />
            <Route path="/receitas/:id/editar" element={<ReceitaEditor />} />
          </Routes></PlanLimitProvider>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.checkLimit.mockResolvedValue({ allowed: true, plan: 'lite' });
  mocks.fetchReceitasPage.mockResolvedValue({ receitas: [recipe], total: 1 });
  mocks.fetchTodasReceitas.mockResolvedValue([recipe]);
  mocks.fetchReceitaCompleta.mockResolvedValue(recipe);
  mocks.fetchTiposProduto.mockResolvedValue([]);
  mocks.saveReceitaCompleta.mockImplementation(async request => ({ id: request.p_receita_id, numero_sequencial: 1, updated_at: '2026-11-03T00:00:00Z' }));
  mocks.from.mockImplementation(() => {
    const query = {
      select: () => query, eq: () => query, ilike: () => query, neq: () => query,
      order: () => query, update: () => query, insert: () => query, delete: () => query,
      in: () => query,
      single: async () => ({ data: null, error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (result: unknown) => void) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return query;
  });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('recipe editor navigation', () => {
  it('shows immediate feedback during a slow plan check without opening the form or checking twice', async () => {
    let finishCheck!: (result: unknown) => void;
    mocks.checkLimit.mockReturnValueOnce(new Promise(resolve => { finishCheck = resolve; }));
    openPage('/receitas');
    fireEvent.click(await screen.findByRole('button', { name: 'Nova Receita' }));
    const waiting = screen.getByRole('button', { name: 'Conferindo plano…' });
    expect(waiting).toBeDisabled();
    expect(waiting).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(waiting);
    expect(mocks.checkLimit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByLabelText('Nome da Receita *')).toBeNull();
    await act(async () => { finishCheck({ allowed: false, reason: 'limit_exceeded', currentCount: 5, maxAllowed: 5, plan: 'lite' }); });
    expect(await screen.findByRole('dialog')).toHaveTextContent('limite de 5 receitas');
    fireEvent.click(screen.getByRole('button', { name: 'Agora não' }));
    expect(screen.getByRole('button', { name: 'Nova Receita' })).toBeEnabled();
  });
  it('blocks the sixth recipe at the list button, even when the current filter shows one recipe', async () => {
    mocks.checkLimit.mockResolvedValue({ allowed: false, reason: 'limit_exceeded', currentCount: 5, maxAllowed: 5, plan: 'lite' });
    openPage('/receitas?busca=Bolo');
    fireEvent.click(await screen.findByRole('button', { name: 'Nova Receita' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('limite de 5 receitas do plano Iniciante');
    expect(screen.queryByLabelText('Nome da Receita *')).toBeNull();
    expect(mocks.saveReceitaCompleta).not.toHaveBeenCalled();
    const mascot = document.querySelector('.plan-mascot');
    const later = screen.getByRole('button', { name: 'Agora não' });
    const plans = screen.getByRole('button', { name: 'Conhecer planos' });
    fireEvent.pointerEnter(later); expect(mascot).toHaveAttribute('data-mood', 'sad');
    fireEvent.pointerLeave(later); expect(mascot).toHaveAttribute('data-mood', 'neutral');
    fireEvent.focus(plans); expect(mascot).toHaveAttribute('data-mood', 'happy');
    fireEvent.blur(plans); fireEvent.click(later);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('Endereço atual')).toHaveTextContent('/receitas?busca=Bolo');
    fireEvent.click(screen.getByRole('button', { name: 'Nova Receita' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Conhecer planos' }));
    expect(await screen.findByRole('heading', { name: 'Conheça nossos planos' })).toBeVisible();
  });
  it('guards a direct new-recipe URL without mounting its form', async () => {
    mocks.checkLimit.mockResolvedValue({ allowed: false, reason: 'limit_exceeded', currentCount: 5, maxAllowed: 5, plan: 'lite' });
    openPage('/receitas/nova');
    await screen.findByRole('dialog');
    expect(screen.queryByLabelText('Nome da Receita *')).toBeNull();
  });
  it('opens creation as a page and returns to the same search and filters', async () => {
    openPage('/receitas?busca=Bolo&subReceita=normal');
    fireEvent.click(await screen.findByRole('button', { name: 'Nova Receita' }));
    expect(await screen.findByRole('heading', { name: 'Nova Receita' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Endereço atual')).toHaveTextContent('/receitas/nova?busca=Bolo&subReceita=normal');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para receitas' }));
    expect(await screen.findByPlaceholderText('Buscar receita')).toHaveValue('Bolo');
    expect(screen.getByLabelText('Endereço atual')).toHaveTextContent('/receitas?busca=Bolo&subReceita=normal');
  });

  it('opens the selected recipe from its card, with existing data', async () => {
    openPage('/receitas');
    await screen.findByRole('button', { name: 'Editar' });
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    await waitFor(() => expect(screen.getByLabelText('Nome da Receita *')).toHaveValue(recipe.nome));
    expect(screen.getByLabelText('Endereço atual')).toHaveTextContent('/receitas/recipe-1/editar');
    expect(mocks.fetchReceitaCompleta).toHaveBeenCalledTimes(1);
    expect(mocks.from).not.toHaveBeenCalledWith('produtos');
    fireEvent.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(await screen.findByText('Farinha de teste')).toBeInTheDocument();
    await waitFor(() => expect(mocks.from).toHaveBeenCalledWith('produtos'));
  });

  it('refreshes the photo on return even if only the image was saved in Geral', async () => {
    openPage('/receitas?busca=Bolo');
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar foto de Bolo de teste' }));
    const confirm = await screen.findByRole('button', { name: 'Confirmar foto' });
    const updated = { ...recipe, imagem_url: '/bolo.jpg' };
    mocks.fetchReceitaCompleta.mockResolvedValue(updated);
    mocks.fetchReceitasPage.mockResolvedValue({ receitas: [updated], total: 1 });
    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para receitas' }));
    expect(await screen.findByAltText(recipe.nome)).toHaveAttribute('src', updated.imagem_url);
    expect(screen.getByPlaceholderText('Buscar receita')).toHaveValue('Bolo');
    expect(mocks.saveReceitaCompleta).not.toHaveBeenCalled();
  });

  it('loads a direct edit URL and returns to the list after saving', async () => {
    openPage('/receitas/recipe-1/editar?busca=Bolo');
    await waitFor(() => expect(screen.getByLabelText('Nome da Receita *')).toHaveValue(recipe.nome));
    fireEvent.change(screen.getByLabelText('Nome da Receita *'), { target: { value: 'Bolo atualizado' } });
    for (let step = 0; step < 5; step++) fireEvent.click(screen.getByRole('button', { name: 'Próximo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => expect(mocks.saveReceitaCompleta).toHaveBeenCalledWith(expect.objectContaining({ p_receita_id: recipe.id, p_criar: false, p_receita: expect.objectContaining({ nome: 'Bolo atualizado' }) })));
    expect(await screen.findByPlaceholderText('Buscar receita')).toHaveValue('Bolo');
  });

  it('keeps unsaved edits on a failed save and lets the user cancel', async () => {
    mocks.saveReceitaCompleta.mockRejectedValue(new Error('Falha simulada'));
    openPage('/receitas/recipe-1/editar');
    await waitFor(() => expect(screen.getByLabelText('Nome da Receita *')).toHaveValue(recipe.nome));
    fireEvent.change(screen.getByLabelText('Nome da Receita *'), { target: { value: 'Alteração não salva' } });
    for (let step = 0; step < 5; step++) fireEvent.click(screen.getByRole('button', { name: 'Próximo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled());
    expect(mocks.saveReceitaCompleta).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Editar Receita' })).toBeInTheDocument();
    for (let step = 0; step < 5; step++) fireEvent.click(screen.getByRole('button', { name: 'Etapa anterior' }));
    expect(screen.getByLabelText('Nome da Receita *')).toHaveValue('Alteração não salva');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByPlaceholderText('Buscar receita')).toBeInTheDocument();
  });

  it('creates through all six steps and returns only after saving', async () => {
    openPage('/receitas/nova');
    fireEvent.change(await screen.findByLabelText('Nome da Receita *'), { target: { value: 'Bolo novo' } });
    for (let step = 0; step < 4; step++) fireEvent.click(screen.getByRole('button', { name: 'Próximo' }));
    fireEvent.change(screen.getByLabelText('Tipo de Produto'), { target: { value: 'type' } });
    fireEvent.click(screen.getByRole('button', { name: 'Próximo' }));
    fireEvent.change(await screen.findByLabelText('Markup'), { target: { value: 'markup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }));
    await waitFor(() => expect(mocks.saveReceitaCompleta).toHaveBeenCalledWith(expect.objectContaining({ p_criar: true, p_receita: expect.objectContaining({ nome: 'Bolo novo' }) })));
    expect(await screen.findByPlaceholderText('Buscar receita')).toBeInTheDocument();
  });

  it('keeps the selected list page when editing and returning', async () => {
    mocks.fetchReceitasPage.mockResolvedValue({ receitas: [recipe], total: 49 });
    openPage('/receitas?pagina=2');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    await screen.findByRole('heading', { name: 'Editar Receita' });
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para receitas' }));
    expect(await screen.findByText('Página 2 de 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await waitFor(() => expect(mocks.fetchReceitasPage).toHaveBeenLastCalledWith('owner', expect.any(Object), 3, 24, expect.any(AbortSignal)));
  });

  it('changes steps through the compact selector without losing form data', async () => {
    await act(async () => { openPage('/receitas/nova'); });
    fireEvent.change(screen.getByLabelText('Nome da Receita *'), { target: { value: 'Bolo no celular' } });
    fireEvent.keyDown(screen.getByLabelText('Etapa da receita'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: '6 Precificação' }));
    expect(screen.getByRole('button', { name: 'Criar' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByLabelText('Etapa da receita'), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: '1 Geral' }));
    expect(screen.getByLabelText('Nome da Receita *')).toHaveValue('Bolo no celular');
  });

  it('does not open an empty creation form when an edit URL cannot load', async () => {
    mocks.fetchReceitaCompleta.mockResolvedValue(null);
    openPage('/receitas/missing/editar');
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar esta receita');
    expect(screen.queryByLabelText('Nome da Receita *')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para receitas' }));
    expect(await screen.findByPlaceholderText('Buscar receita')).toBeInTheDocument();
  });
});
