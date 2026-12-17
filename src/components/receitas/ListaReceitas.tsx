import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { tiposProdutoKey } from '@/lib/tiposProdutoData';
import { fetchTodasReceitas, RECEITAS_PAGE_SIZE, receitaEditorQueryOptions, receitasListQueryOptions } from '@/lib/receitasData';
import type { MarkupDetalhado } from '@/types/configurations';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search, Loader2, Download } from 'lucide-react';
import { useReceitas } from '@/hooks/useReceitas';
import { useExportReceitas } from '@/hooks/useExportReceitas';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { ReceitaCard, RECEITA_ROW_GRID } from './ReceitaCard';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { preloadRoute } from '@/lib/routePreload';
import { useTranslation } from 'react-i18next';
import type { ReceitaResumo } from '@/types/receitas';
import { usePlanGate } from '@/contexts/PlanLimitContext';

const ExportMarkupModal = lazy(() => import('./ExportMarkupModal').then(m => ({ default: m.ExportMarkupModal })));

export function ListaReceitas() {
  usePortugalTranslation();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { fetchTiposProduto } = useReceitas();
  const queryClient = useQueryClient();
  const { exportarReceitas, exporting } = useExportReceitas();
  const { user } = useAuth();
  const { requestAccess } = usePlanGate();
  const [checkingPlan, setCheckingPlan] = useState(false);
  const handleNewRecipe = async () => {
    if (checkingPlan) return;
    preloadRoute('/receitas/editar');
    setCheckingPlan(true);
    try {
      if (await requestAccess('receitas')) navigate(`/receitas/nova${location.search}`);
    } finally { setCheckingPlan(false); }
  };
  const userId = user?.id;
  const listStartRef = useRef<HTMLDivElement>(null);

  const search = searchParams.get('busca') || '';
  const tipoFilter = searchParams.get('tipo') || 'all';
  const subReceitaFilter = searchParams.get('subReceita') || 'all';
  const setFilter = (name: string, value: string) => {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('pagina');
      if (!value || (name !== 'busca' && value === 'all')) next.delete(name);
      else next.set(name, value);
      return next;
    }, { replace: true });
  };
  const requestedPage = Number(searchParams.get('pagina'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [debouncedSearch, setDebouncedSearch] = useState(search.trim());
  const [showExportModal, setShowExportModal] = useState(false);
  const [preparingExport, setPreparingExport] = useState(false);
  const [markupsDisponiveis, setMarkupsDisponiveis] = useState<Array<{ id: string; nome: string }>>([]);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = { search: debouncedSearch, tipo: tipoFilter, subReceita: subReceitaFilter };
  const receitasQuery = useQuery({
    ...receitasListQueryOptions(user?.id || '', filters, page),
    enabled: !!user,
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === user?.id ? previous : undefined,
  });
  const receitas = receitasQuery.data?.receitas || [];
  const total = receitasQuery.data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / RECEITAS_PAGE_SIZE));
  const loading = receitasQuery.isPending;
  const exportBusy = exporting || preparingExport;
  const setPage = (value: number) => {
    listStartRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (value <= 1) next.delete('pagina');
      else next.set('pagina', String(value));
      return next;
    }, { replace: true });
  };
  useEffect(() => {
    if (!receitasQuery.isPlaceholderData && receitasQuery.data && page > totalPages) {
      setSearchParams(previous => {
        const next = new URLSearchParams(previous);
        if (totalPages === 1) next.delete('pagina');
        else next.set('pagina', String(totalPages));
        return next;
      }, { replace: true });
    }
  }, [receitasQuery.data, receitasQuery.isPlaceholderData, page, totalPages, setSearchParams]);

  const tiposQuery = useQuery({
    queryKey: tiposProdutoKey(user?.id),
    queryFn: ({ signal }) => fetchTiposProduto(signal),
    enabled: !!user,
    staleTime: 60_000,
  });
  const tiposProduto = tiposQuery.data || [];
  const { data: markupConfigsMap = {}, isPending: loadingConfigs } = useQuery({
    queryKey: ['receitas-markup-configs', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('user_configurations')
        .select('type, configuration').eq('user_id', user!.id).ilike('type', 'markup_%');
      if (error) throw error;
      return Object.fromEntries((data || []).map(item => [item.type, item.configuration])) as Record<string, MarkupDetalhado>;
    },
    enabled: !!user,
    staleTime: 30_000,
    retry: false,
  });
  const loadReceitas = () => queryClient.invalidateQueries({ queryKey: ['receitas-lista', user?.id] });

  useEffect(() => {
    if (!userId) return;
    let listTimer: ReturnType<typeof setTimeout> | undefined;
    let configTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshList = () => {
      clearTimeout(listTimer);
      listTimer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['receitas-lista', userId] });
      }, 800);
    };
    const refreshConfig = () => {
      clearTimeout(configTimer);
      configTimer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['receitas-markup-configs', userId] });
      }, 800);
    };
    const channel = supabase.channel(`lista-receitas-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'receitas', filter: `user_id=eq.${userId}` }, refreshList)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_configurations', filter: `user_id=eq.${userId}` }, payload => {
        // Ignore unrelated settings; deletes may carry only the primary key.
        const current = payload.new as { type?: string };
        const previous = payload.old as { type?: string };
        const type = current?.type || previous?.type;
        if (!type || type.toLowerCase().startsWith('markup_')) refreshConfig();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'markups', filter: `user_id=eq.${userId}` }, refreshList)
      .subscribe();
    return () => {
      clearTimeout(listTimer);
      clearTimeout(configTimer);
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  const loadMarkups = async () => {
    if (!user) return;

    const { data, error } = await supabase
      .from('markups')
      .select('id, nome')
      .eq('user_id', user.id)
      .eq('ativo', true)
      .neq('tipo', 'sub_receita')
      .order('nome');

    if (error) {
      console.error('Erro ao carregar markups:', error);
      return;
    }

    setMarkupsDisponiveis(data || []);
  };

  const handleExportClick = async () => {
    await loadMarkups();
    setShowExportModal(true);
  };

  const handleExportConfirm = async (markupId: string | null, markupNome: string | null) => {
    setShowExportModal(false);
    if (!user) return;
    setPreparingExport(true);
    try {
      const todasReceitas = await fetchTodasReceitas(user.id, filters);
      await exportarReceitas(todasReceitas, markupId, markupNome);
    } catch {
      toast.error('Não foi possível carregar todas as receitas para exportar. Tente novamente.');
    } finally {
      setPreparingExport(false);
    }
  };

  const handleEdit = (receita: ReceitaResumo) => {
    preloadRoute('/receitas/editar');
    if (userId) void queryClient.prefetchQuery(receitaEditorQueryOptions(userId, receita.id));
    navigate(`/receitas/${receita.id}/editar${location.search}`);
  };

  return (
    <>
      <div ref={listStartRef} className="min-w-0 space-y-3 scroll-mt-20">
        <h1 className="sr-only">{t('receitas.recipes')}</h1>
        <div role="group" aria-label="Buscar, filtrar e gerenciar receitas" className="grid min-w-0 grid-cols-2 items-center gap-2 lg:flex lg:flex-wrap">
          <div className="relative col-span-2 min-w-0 lg:min-w-[190px] lg:max-w-[360px] lg:flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('receitas.searchRecipe')}
              value={search}
              onChange={(e) => setFilter('busca', e.target.value)}
              aria-label={t('receitas.searchRecipe')}
              className="h-10 bg-card pl-9"
            />
          </div>
          <Select value={tipoFilter} onValueChange={value => setFilter('tipo', value)} onOpenChange={open => { if (open && !tiposQuery.isFetching) void tiposQuery.refetch(); }}>
            <SelectTrigger className="h-10 min-w-0 bg-card lg:w-[160px]" aria-label="Filtrar por tipo de produto" aria-busy={tiposQuery.isFetching} aria-describedby={tiposQuery.isError ? 'tipos-filter-error' : undefined}>
              <SelectValue placeholder={t('common.type')}>
                {tipoFilter === 'all' ? t('receitas.allTypes') : tiposProduto.find(tipo => tipo.id === tipoFilter)?.nome || (tiposQuery.isPending ? 'Carregando tipo…' : 'Tipo indisponível')}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('receitas.allTypes')}</SelectItem>
              {tiposProduto.map((tipo) => (
                <SelectItem key={tipo.id} value={tipo.id}>
                {tipo.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={subReceitaFilter} onValueChange={value => setFilter('subReceita', value)}>
            <SelectTrigger className="h-10 min-w-0 bg-card lg:w-[152px]" aria-label="Filtrar por sub-receita">
              <SelectValue placeholder="Sub-receitas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('receitas.allRecipes')}</SelectItem>
              <SelectItem value="subreceita">{t('receitas.onlySubRecipes')}</SelectItem>
              <SelectItem value="normal">{t('receitas.excludeSubRecipes')}</SelectItem>
            </SelectContent>
          </Select>
          <div className="col-span-2 grid min-w-0 grid-cols-2 gap-2 lg:ml-auto lg:flex lg:flex-none">
            <Button 
              onClick={handleExportClick}
              variant="outline"
              className="h-10 min-w-0 gap-1.5 px-2 text-xs sm:gap-2 sm:px-3 sm:text-sm"
              disabled={total === 0 || exportBusy || receitasQuery.isFetching}
            >
              {exportBusy ? (
                <>
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  {t('receitas.exporting')}
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 shrink-0" />
                  {t('receitas.exportExcel')}
                </>
              )}
            </Button>
            <Button onClick={handleNewRecipe} onPointerEnter={() => preloadRoute('/receitas/editar')} onFocus={() => preloadRoute('/receitas/editar')} disabled={checkingPlan} aria-busy={checkingPlan} className="h-10 min-w-0 gap-1.5 px-2 text-xs sm:gap-2 sm:px-3 sm:text-sm">
              {checkingPlan ? <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />}
              {checkingPlan ? 'Conferindo plano…' : t('receitas.newRecipe')}
            </Button>
          </div>
        </div>

        {tiposQuery.isPending && <p role="status" className="text-sm text-muted-foreground">{localizeText("Carregando tipos de produto…")}</p>}
        {tiposQuery.isError && (
          <div id="tipos-filter-error" role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 p-3 text-sm">
            <span>Não foi possível carregar os tipos de produto.</span>
            <Button variant="outline" disabled={tiposQuery.isFetching} onClick={() => void tiposQuery.refetch()}>Tentar novamente</Button>
          </div>
        )}
        {receitasQuery.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 p-3">
            <span>Não foi possível carregar as receitas.</span>
            <Button variant="outline" onClick={() => void receitasQuery.refetch()}>Tentar novamente</Button>
          </div>
        )}
        <div className="flex min-h-6 items-center justify-between gap-3 text-sm text-muted-foreground">
          <p role="status">{loading ? 'Carregando receitas…' : `${total} receita${total === 1 ? '' : 's'}`}</p>
          {!loading && receitasQuery.isFetching && <span className="flex items-center gap-1.5 text-xs"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Atualizando…</span>}
        </div>
        {loading ? (
          <div className="rounded-xl border bg-card" aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => <div key={index} className="flex items-center gap-3 border-b px-4 py-4 last:border-b-0"><Skeleton className="h-9 w-9 shrink-0" /><Skeleton className="h-4 w-1/3" /><Skeleton className="ml-auto h-4 w-1/6" /></div>)}
          </div>
        ) : receitas.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            {!receitasQuery.isError && t('receitas.noRecipes')}
          </div>
        ) : (
          <div className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card">
            <div className={cn('hidden items-center gap-3 border-b border-border/70 bg-muted/35 px-4 py-3 text-xs font-medium text-muted-foreground xl:grid', RECEITA_ROW_GRID)}>
              <span>Receita</span>
              {['Custo unitário', 'Preço de venda', 'CMV', 'Lucro bruto', 'Lucro líquido'].map(label => <span key={label} className="text-right">{label}</span>)}
              <span className="text-right pr-2">Ações</span>
            </div>
            {receitas.map((receita) => {
              const configKey = receita.markup?.nome
                ? `markup_${receita.markup.nome.toLowerCase().replace(/\s+/g, '_')}`
                : null;
              const preloadedDetalhes = configKey ? markupConfigsMap[configKey] || null : null;
              return (
                <ReceitaCard
                  key={receita.id}
                  receita={receita}
                  onEdit={handleEdit}
                  onDelete={loadReceitas}
                  preloadedDetalhes={preloadedDetalhes}
                  isLoadingPreloaded={loadingConfigs}
                />
              );
            })}
          </div>
        )}
        {totalPages > 1 && (
          <nav aria-label="Paginação de receitas" className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-sm text-muted-foreground">Página {page} de {totalPages}</p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={page <= 1 || receitasQuery.isPlaceholderData} onClick={() => setPage(page - 1)}>Anterior</Button>
              <Button variant="outline" disabled={page >= totalPages || receitasQuery.isPlaceholderData} onClick={() => setPage(page + 1)}>Próxima</Button>
            </div>
          </nav>
        )}
      </div>

      {showExportModal && <Suspense fallback={null}><ExportMarkupModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        onConfirm={handleExportConfirm}
        markups={markupsDisponiveis}
        loading={exportBusy}
      /></Suspense>}
    </>
  );
}
