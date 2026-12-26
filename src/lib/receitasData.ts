import { supabase } from '@/integrations/supabase/client';
import type { ReceitaResumo, ReceitaCompleta, ReceitaComDados } from '@/types/receitas';

export const RECEITAS_PAGE_SIZE = 24;

export async function fetchReceitaParaVisualizacao(userId: string, receitaId: string, signal?: AbortSignal): Promise<ReceitaCompleta> {
  let query = supabase.from('receitas').select(`
    *, tipo_produto:tipos_produto(id, nome), markup:markups(id, nome, tipo),
    ingredientes:receita_ingredientes(*, produto:produtos(id, nome, marcas, custo_unitario, unidade_compra, unidade_uso, fator_conversao)),
    embalagens:receita_embalagens(*, produto:produtos(id, nome, custo_unitario, unidade_compra, unidade_uso, fator_conversao)),
    mao_obra:receita_mao_obra(*),
    sub_receitas:receita_sub_receitas!receita_sub_receitas_receita_id_fkey(
      *, sub_receita:receitas!receita_sub_receitas_sub_receita_id_fkey(id, nome, preco_venda, rendimento_unidade, rendimento_valor)
    )
  `).eq('user_id', userId).eq('id', receitaId);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query.single();
  if (error) throw error;
  if (!data) throw new Error('Receita não encontrada.');
  // Preparation steps have no foreign key relation exposed by PostgREST.
  // Load them only after the owner-scoped recipe lookup succeeds.
  let stepsQuery = supabase.from('receita_passos_preparo').select('*').eq('receita_id', receitaId).order('ordem');
  if (signal) stepsQuery = stepsQuery.abortSignal(signal);
  const { data: passos, error: stepsError } = await stepsQuery;
  if (stepsError) throw stepsError;
  const receita = data as unknown as ReceitaCompleta;
  return { ...receita, ingredientes: receita.ingredientes || [], embalagens: receita.embalagens || [],
    mao_obra: receita.mao_obra || [], sub_receitas: receita.sub_receitas || [],
    passos: passos || [],
  };
}

export const RECEITA_COMPONENTES_CUSTO = `
    ingredientes:receita_ingredientes(quantidade, produto:produtos(custo_unitario, unidade_uso, fator_conversao)),
    embalagens:receita_embalagens(quantidade, produto:produtos(custo_unitario, unidade_uso, fator_conversao)),
    mao_obra:receita_mao_obra(valor_total),
    sub_receitas:receita_sub_receitas!receita_sub_receitas_receita_id_fkey(
      quantidade, sub_receita_id, sub_receita:receitas!receita_sub_receitas_sub_receita_id_fkey(preco_venda, rendimento_valor, status, markup:markups(tipo))
    )
`;
export const RECEITA_CUSTO_SELECT = `
    *, tipo_produto:tipos_produto(id, nome), markup:markups(id, nome, tipo), ${RECEITA_COMPONENTES_CUSTO}
`;
// Avoid downloading edit-only fields and the sub-recipe's own markup join for every row.
const RECEITA_LISTA_SELECT = `
    id, user_id, numero_sequencial, nome, imagem_url, tipo_produto_id, rendimento_valor, rendimento_unidade,
    tempo_preparo_total, tempo_preparo_mao_obra, markup_id, preco_venda,
    tipo_produto:tipos_produto(id, nome), markup:markups(id, nome, tipo, margem_lucro),
    ingredientes:receita_ingredientes(quantidade, produto:produtos(custo_unitario, unidade_uso, fator_conversao)),
    embalagens:receita_embalagens(quantidade, produto:produtos(custo_unitario, unidade_uso, fator_conversao)),
    mao_obra:receita_mao_obra(valor_total),
    sub_receitas:receita_sub_receitas!receita_sub_receitas_receita_id_fkey(
      quantidade, sub_receita:receitas!receita_sub_receitas_sub_receita_id_fkey(preco_venda, rendimento_valor)
    )
`;
export interface ReceitaFilters {
  search?: string;
  tipo?: string;
  status?: 'rascunho' | 'finalizada';
  subReceita?: string;
}

// Keep the same costing rules used by the editor. Counts come from relations
// already fetched for costing, avoiding three redundant aggregate joins.
interface ProdutoCusto {
  quantidade: number;
  produto?: { custo_unitario: number; unidade_uso: string | null; fator_conversao: number | null } | null;
}
interface ComponentesCusto {
  ingredientes?: ProdutoCusto[];
  embalagens?: ProdutoCusto[];
  mao_obra?: { valor_total: number }[];
  sub_receitas?: { quantidade: number; sub_receita?: { preco_venda: number; rendimento_valor: number | null } | null }[];
}
export function calcularDadosReceita<T extends ComponentesCusto>(receita: T) {
  const custoProdutos = (items: ProdutoCusto[] | undefined) => (items || []).reduce((sum, item) => {
    const produto = item.produto;
    if (!produto) return sum;
    const unitario = produto.unidade_uso
      ? produto.custo_unitario / (produto.fator_conversao || 1)
      : produto.custo_unitario;
    return sum + unitario * item.quantidade;
  }, 0);
  return {
    ...receita,
    total_ingredientes: receita.ingredientes?.length || 0,
    total_embalagens: receita.embalagens?.length || 0,
    total_sub_receitas: receita.sub_receitas?.length || 0,
    custo_ingredientes: custoProdutos(receita.ingredientes),
    custo_embalagens: custoProdutos(receita.embalagens),
    custo_mao_obra: receita.mao_obra?.reduce((sum, item) => sum + (item.valor_total || 0), 0) || 0,
    custo_sub_receitas: receita.sub_receitas?.reduce((sum, item) => {
      if (!item.sub_receita) return sum;
      const { preco_venda, rendimento_valor } = item.sub_receita;
      return sum + (rendimento_valor && rendimento_valor > 0 ? preco_venda / rendimento_valor : preco_venda) * item.quantidade;
    }, 0) || 0,
  };
}

export function fetchReceitasPage(userId: string, filters: ReceitaFilters, page: number, pageSize: number, signal: AbortSignal | undefined, full: true): Promise<{ receitas: ReceitaComDados[]; total: number }>;
export function fetchReceitasPage(userId: string, filters?: ReceitaFilters, page?: number, pageSize?: number, signal?: AbortSignal): Promise<{ receitas: ReceitaResumo[]; total: number }>;
export async function fetchReceitasPage(
  userId: string,
  filters: ReceitaFilters = {},
  page = 1,
  pageSize = RECEITAS_PAGE_SIZE,
  signal?: AbortSignal,
  full = false,
): Promise<{ receitas: ReceitaResumo[]; total: number }> {
  let subMarkupIds: string[] = [];
  if (filters.subReceita === 'subreceita' || filters.subReceita === 'normal') {
    let markupsQuery = supabase.from('markups').select('id').eq('user_id', userId).eq('tipo', 'sub_receita');
    if (signal) markupsQuery = markupsQuery.abortSignal(signal);
    const { data, error } = await markupsQuery;
    if (error) throw error;
    subMarkupIds = (data || []).map(item => item.id);
    if (filters.subReceita === 'subreceita' && !subMarkupIds.length) return { receitas: [], total: 0 };
  }

  let query = supabase.from('receitas').select(full ? RECEITA_CUSTO_SELECT : RECEITA_LISTA_SELECT, { count: 'exact' }).eq('user_id', userId)
    .order('numero_sequencial', { ascending: false }).order('id', { ascending: false });
  const orFilters: string[] = [];
  const search = filters.search?.trim();
  if (search) {
    if (/^\d+$/.test(search) && Number.isSafeInteger(Number(search)) && Number(search) <= 2147483647) {
      orFilters.push(`numero_sequencial.eq.${Number(search)},nome.ilike.%${search}%`);
    } else {
      query = query.ilike('nome', `%${search}%`);
    }
  }
  if (filters.tipo && filters.tipo !== 'all') query = query.eq('tipo_produto_id', filters.tipo);
  if (filters.status) query = query.eq('status', filters.status);
  if (subMarkupIds.length) {
    if (filters.subReceita === 'subreceita') query = query.in('markup_id', subMarkupIds);
    else orFilters.push(`markup_id.is.null,markup_id.not.in.(${subMarkupIds.join(',')})`);
  }
  if (orFilters.length) {
    query = query.or(orFilters.length === 1 ? orFilters[0] : `and(${orFilters.map(filter => `or(${filter})`).join(',')})`);
  }
  const size = Math.min(250, Math.max(1, Math.floor(pageSize)));
  const start = (Math.max(1, Math.floor(page)) - 1) * size;
  query = query.range(start, start + size - 1);
  if (signal) query = query.abortSignal(signal);
  const { data, error, count } = await query;
  if (error) throw error;
  // Both projections fetch the same cost components; PostgREST's type parser
  // cannot infer a conditional select string.
  const rows = (data || []) as unknown as ComponentesCusto[];
  return { receitas: rows.map(calcularDadosReceita) as unknown as ReceitaResumo[], total: count || 0 };
}

// Export all filtered records, including records outside the visible page and
// beyond PostgREST's default row limit. Only called when the user exports.
export async function fetchTodasReceitas(userId: string, filters: ReceitaFilters = {}) {
  const receitas: ReceitaComDados[] = [];
  let page = 1;
  while (true) {
    const result = await fetchReceitasPage(userId, filters, page, 250, undefined, true);
    receitas.push(...result.receitas);
    if (!result.receitas.length || receitas.length >= result.total) return receitas;
    page++;
  }
}

/** Share the request initiated by the list with the editor's lazy route. */
export function receitaEditorQueryOptions(userId: string, receitaId: string) {
  return {
    queryKey: ['receita-editor', userId, receitaId] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchReceitaParaVisualizacao(userId, receitaId, signal),
    // A click's prefetch can be reused by the route, but an expired snapshot is refreshed before editing.
    staleTime: 5_000,
    gcTime: 30_000,
    retry: false,
  };
}

/** Same cache key for navigation intent and the list, scoped to the account and filters. */
export function receitasListQueryOptions(userId: string, filters: ReceitaFilters = { search: '', tipo: 'all', subReceita: 'all' }, page = 1) {
  return {
    queryKey: ['receitas-lista', userId, filters, page] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchReceitasPage(userId, filters, page, RECEITAS_PAGE_SIZE, signal),
    staleTime: 5_000,
    retry: false,
    refetchOnWindowFocus: false,
  };
}
