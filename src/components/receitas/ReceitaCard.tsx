import type { MarkupDetalhado } from '@/types/configurations';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { formatMoney } from '@/lib/business-region';
import { useState, lazy, Suspense } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import type { LucideIcon } from 'lucide-react';
import { Edit, Trash2, Download, Eye, Copy, ChevronDown } from 'lucide-react';
import { useReceitas } from '@/hooks/useReceitas';
import { Skeleton } from '@/components/ui/skeleton';
import { useExportReceitaPDF } from '@/hooks/useExportReceitaPDF';
import type { ReceitaResumo, ReceitaCompleta } from '@/types/receitas';
import { RecipeCmvCompact } from './RecipeCmv';
import { sheetBaseCost } from '@/lib/markupMath';
import { preloadRoute } from '@/lib/routePreload';
import { cn } from '@/lib/utils';

const ReceitaPreviewModal = lazy(() => import('./ReceitaPreviewModal').then(m => ({ default: m.ReceitaPreviewModal })));
const ExcluirReceitaModal = lazy(() => import('./ExcluirReceitaModal').then(m => ({ default: m.ExcluirReceitaModal })));

interface ReceitaCardProps {
  receita: ReceitaResumo;
  onEdit: (receita: ReceitaResumo) => void;
  onDelete: () => void;
  preloadedDetalhes: MarkupDetalhado | null;
  isLoadingPreloaded?: boolean;
}

const ActionButton = ({ icon: Icon, title, onClick, disabled, prefetch, danger }: {
  icon: LucideIcon; title: string; onClick?: ButtonProps['onClick']; disabled?: boolean; prefetch?: () => void; danger?: boolean;
}) => (
  <Button variant="ghost" size="icon" className={cn('h-10 w-10 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground xl:h-9 xl:w-9',
    danger && 'hover:bg-destructive/10 hover:text-destructive')}
    onClick={onClick} disabled={disabled} aria-label={title} title={title} onPointerEnter={prefetch} onFocus={prefetch}>
    <Icon className="h-4 w-4" aria-hidden="true" />
  </Button>
);

export const RECEITA_ROW_GRID = 'xl:grid-cols-[minmax(0,2.2fr)_repeat(5,minmax(0,1fr))_180px]';

export function ReceitaCard({ receita, onEdit, onDelete, preloadedDetalhes: markupDetalhes, isLoadingPreloaded: isLoadingDetalhes }: ReceitaCardProps) {
  usePortugalTranslation();
  const { fetchReceitaCompleta, duplicarReceita } = useReceitas();
  const { exportarReceitaPDF, exporting: exportingPDF } = useExportReceitaPDF();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [receitaCompleta, setReceitaCompleta] = useState<ReceitaCompleta | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const custoTotal = (receita.custo_ingredientes || 0) + (receita.custo_embalagens || 0) +
    (receita.custo_mao_obra || 0) + (receita.custo_sub_receitas || 0);
  const isSubReceita = receita.markup?.tipo === 'sub_receita';
  const custoBase = sheetBaseCost(custoTotal, receita.rendimento_valor, isSubReceita);
  // Preparations are stored at batch cost; the list's unit-cost column is per yield unit.
  const custoUnitario = sheetBaseCost(custoTotal, receita.rendimento_valor, false);
  const hasPrice = receita.preco_venda > 0;
  const lucroBruto = receita.preco_venda - custoBase;
  const calcularLucroLiquido = () => {
    if (!markupDetalhes || !receita.markup) return 0;
    const valorEmRealBloco = markupDetalhes.valorEmReal || 0;
    const gastosReais = receita.preco_venda * ((markupDetalhes.gastoSobreFaturamento || 0) / 100);
    const impostosReais = receita.preco_venda * ((markupDetalhes.impostos || 0) / 100);
    const taxasReais = receita.preco_venda * ((markupDetalhes.taxas || 0) / 100);
    const comissoesReais = receita.preco_venda * ((markupDetalhes.comissoes || 0) / 100);
    const outrosReais = receita.preco_venda * ((markupDetalhes.outros || 0) / 100);
    return receita.preco_venda - (custoBase + valorEmRealBloco) -
      (gastosReais + impostosReais + taxasReais + comissoesReais + outrosReais);
  };
  const lucroLiquido = calcularLucroLiquido();
  const moneyClass = 'text-sm font-semibold tabular-nums sm:text-[15px] break-words';
  const profitColor = (value: number) => value > 0 ? 'text-emerald-600 dark:text-emerald-400' : value < 0 ? 'text-destructive' : 'text-muted-foreground';

  const handleOpenPreview = async () => {
    setLoadingPreview(true);
    try {
      const dados = await fetchReceitaCompleta(receita.id);
      if (dados) {
        setReceitaCompleta(dados);
        setPreviewOpen(true);
      }
    } catch (error) {
      console.error('Erro ao carregar preview:', error);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDownloadPDF = async () => {
    await exportarReceitaPDF(receita.id);
  };

  const handleDuplicate = async () => {
    setDuplicating(true);
    try {
      const success = await duplicarReceita(receita.id);
      if (success) onDelete();
    } finally {
      setDuplicating(false);
    }
  };


  return (
    <div data-recipe-id={receita.id} className="min-w-0 border-b border-border/70 last:border-b-0 hover:bg-muted/20">
      <div className={cn('grid min-w-0 grid-cols-2 items-center gap-x-4 gap-y-3 px-3 py-3 sm:grid-cols-3 sm:px-4 xl:gap-x-3 xl:gap-y-0 xl:py-3', RECEITA_ROW_GRID)}>
        <div className="col-span-full flex min-w-0 items-start gap-2.5 xl:col-span-1">
          <button type="button" className="flex h-9 min-w-9 shrink-0 items-center justify-center gap-0.5 rounded-lg bg-primary/10 px-1.5 text-xs font-semibold text-primary tabular-nums hover:bg-primary/15"
            onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-label={`Detalhes de ${receita.nome}`} title="Ver detalhes">
            {receita.numero_sequencial}
            <ChevronDown aria-hidden="true" className={cn('h-3 w-3 transition-transform', expanded && 'rotate-180')} />
          </button>
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-sm font-semibold leading-snug">{receita.nome}</h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              {receita.tipo_produto?.nome && <span>{receita.tipo_produto.nome}</span>}
              {receita.markup?.nome && <span className="font-medium text-primary">{isSubReceita ? 'Sub-receita' : receita.markup.nome}</span>}
            </p>
          </div>
        </div>
        <Metric label="Custo unitário"><span className={cn(moneyClass, 'text-primary')}>{formatMoney(custoUnitario)}</span></Metric>
        <Metric label="Preço de venda"><span className={moneyClass}>{!isSubReceita && hasPrice ? formatMoney(receita.preco_venda) : '—'}</span></Metric>
        <Metric label="CMV">
          <RecipeCmvCompact cost={custoBase} price={receita.preco_venda} markup={receita.markup} details={markupDetalhes}
            loading={isLoadingDetalhes} valueClassName={moneyClass} />
        </Metric>
        <Metric label="Lucro bruto"><span className={cn(moneyClass, isSubReceita || !hasPrice ? 'text-muted-foreground' : profitColor(lucroBruto))}>
          {isSubReceita || !hasPrice ? '—' : formatMoney(lucroBruto)}
        </span></Metric>
        <Metric label="Lucro líquido">
          {isLoadingDetalhes && !isSubReceita && hasPrice ? <Skeleton className="ml-auto h-5 w-16" /> :
            <span className={cn(moneyClass, isSubReceita || !hasPrice || !markupDetalhes ? 'text-muted-foreground' : profitColor(lucroLiquido))}>
              {isSubReceita || !hasPrice || !markupDetalhes ? '—' : formatMoney(lucroLiquido)}
            </span>}
        </Metric>

        <div className="col-span-full flex items-center justify-end border-t border-border/60 pt-2 xl:col-span-1 xl:border-0 xl:pt-0">
          <ActionButton icon={Download} title="Baixar PDF" onClick={handleDownloadPDF} disabled={exportingPDF} />
          <ActionButton icon={Eye} title="Visualizar" onClick={handleOpenPreview} disabled={loadingPreview} />
          <ActionButton icon={Edit} title="Editar" onClick={() => onEdit(receita)} prefetch={() => preloadRoute('/receitas/editar')} />
          <ActionButton icon={Copy} title="Duplicar" onClick={handleDuplicate} disabled={duplicating} />
          <ActionButton icon={Trash2} title={localizeText('Excluir')} onClick={() => setDeleteOpen(true)} danger />
        </div>
      </div>
      {expanded && <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border/60 bg-muted/30 px-4 py-3 text-xs">
        <Detail label="Rendimento" value={`${receita.rendimento_valor || 0} ${receita.rendimento_unidade || 'un'}`} />
        <Detail label="Tempo" value={`${receita.tempo_preparo_total || 0} min`} />
        <Detail label="Tempo M.O." value={`${receita.tempo_preparo_mao_obra || 0} min`} />
        <Detail label="Ingredientes" value={receita.total_ingredientes || 0} />
        <Detail label="Sub-receitas" value={receita.total_sub_receitas || 0} />
        <Detail label="Embalagens" value={receita.total_embalagens || 0} />
        <Detail label="Custo total" value={formatMoney(custoTotal)} />
        <Detail label="Mão de obra" value={formatMoney(receita.custo_mao_obra || 0)} />
        <Detail label="Matéria-prima" value={formatMoney(receita.custo_ingredientes || 0)} />
        <Detail label="Embalagem" value={formatMoney(receita.custo_embalagens || 0)} />
        <Detail label="Sub-receitas (custo)" value={formatMoney(receita.custo_sub_receitas || 0)} />
      </div>}
      {deleteOpen && <Suspense fallback={null}><ExcluirReceitaModal receitaId={receita.id} nome={receita.nome}
        onClose={() => setDeleteOpen(false)} onDeleted={onDelete} /></Suspense>}
      {previewOpen && <Suspense fallback={null}><ReceitaPreviewModal receita={receitaCompleta}
        open={previewOpen} onOpenChange={setPreviewOpen} /></Suspense>}
    </div>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0 xl:text-right"><div className="text-[11px] text-muted-foreground xl:sr-only">{label}</div>{children}</div>;
}
function Detail({ label, value }: { label: string; value: string | number }) {
  return <span className="text-muted-foreground">{label} <strong className="font-medium text-foreground">{value}</strong></span>;
}
