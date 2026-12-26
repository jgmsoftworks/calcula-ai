import type { MarkupDetalhado } from '@/types/configurations';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { formatMoney } from '@/lib/business-region';
import { useState, lazy, Suspense } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import type { LucideIcon } from 'lucide-react';
import { Edit, Trash2, Download, Eye, Copy, Scale, Clock, Timer, Wheat, Layers, Package, Tag } from 'lucide-react';
import { useReceitas } from '@/hooks/useReceitas';
import { Skeleton } from '@/components/ui/skeleton';
import { useExportReceitaPDF } from '@/hooks/useExportReceitaPDF';
import type { ReceitaResumo, ReceitaCompleta } from '@/types/receitas';
import { RecipeCmvCompact } from './RecipeCmv';
import { sheetBaseCost } from '@/lib/markupMath';
import { preloadRoute } from '@/lib/routePreload';
import { cn } from '@/lib/utils';
import { ReceitaFoto } from './ReceitaFoto';
import './ReceitaCard.css';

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
  <Button variant="ghost" size="icon" className={cn('h-10 w-10 rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary sm:h-11 sm:w-11',
    danger && 'hover:bg-destructive/10 hover:text-destructive')}
    onClick={onClick} disabled={disabled} aria-label={title} title={title} onPointerEnter={prefetch} onFocus={prefetch}>
    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
  </Button>
);

export function ReceitaCard({ receita, onEdit, onDelete, preloadedDetalhes: markupDetalhes, isLoadingPreloaded: isLoadingDetalhes }: ReceitaCardProps) {
  usePortugalTranslation();
  const { fetchReceitaCompleta, duplicarReceita } = useReceitas();
  const { exportarReceitaPDF, exporting: exportingPDF } = useExportReceitaPDF();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [receitaCompleta, setReceitaCompleta] = useState<ReceitaCompleta | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const costs = [
    { label: 'Matéria-prima', value: receita.custo_ingredientes || 0, color: 'bg-primary' },
    { label: 'Mão de obra', value: receita.custo_mao_obra || 0, color: 'bg-accent' },
    { label: 'Embalagem', value: receita.custo_embalagens || 0, color: 'bg-rose' },
    { label: 'Sub-receitas (custo)', value: receita.custo_sub_receitas || 0, color: 'bg-orange' },
  ];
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
  const moneyClass = 'text-lg font-semibold tabular-nums sm:text-xl break-words leading-snug';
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
    <article data-recipe-id={receita.id} className="recipe-card min-w-0 rounded-2xl border border-border/80 bg-card p-4 shadow-sm transition-colors hover:border-primary/30 sm:p-6">
      <div className="recipe-card-body">
        <ReceitaFoto key={receita.imagem_url} nome={receita.nome} src={receita.imagem_url} onEdit={() => onEdit(receita)} />
        <div className="recipe-heading min-w-0 self-center [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold tabular-nums text-secondary dark:text-foreground">
              #{receita.numero_sequencial}
            </span>
            <h3 className="min-w-0 text-lg font-semibold leading-snug">{receita.nome}</h3>
          </div>
          {(receita.tipo_produto?.nome || receita.markup?.nome) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium sm:text-[13px]">
              {receita.tipo_produto?.nome && (
                <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                  <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{receita.tipo_produto.nome}
                </span>
              )}
              {receita.markup?.nome && (
                <span className={cn('rounded-full px-2.5 py-1 dark:text-foreground',
                  isSubReceita ? 'bg-accent/10 text-accent' : 'bg-primary/10 text-secondary')}>
                  {isSubReceita ? 'Sub-receita' : receita.markup.nome}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="recipe-actions flex flex-wrap items-center justify-between self-center">
          <ActionButton icon={Download} title="Baixar PDF" onClick={handleDownloadPDF} disabled={exportingPDF} />
          <ActionButton icon={Eye} title="Visualizar" onClick={handleOpenPreview} disabled={loadingPreview} />
          <ActionButton icon={Edit} title="Editar" onClick={() => onEdit(receita)} prefetch={() => preloadRoute('/receitas/editar')} />
          <ActionButton icon={Copy} title="Duplicar" onClick={handleDuplicate} disabled={duplicating} />
          <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
          <ActionButton icon={Trash2} title={localizeText('Excluir')} onClick={() => setDeleteOpen(true)} danger />
        </div>
        <dl className="recipe-details grid min-w-0 gap-x-2 gap-y-3">
          <Detail icon={Scale} label="Rendimento" value={`${receita.rendimento_valor || 0} ${receita.rendimento_unidade || 'un'}`} />
          <Detail icon={Clock} label="Tempo" value={`${receita.tempo_preparo_total || 0} min`} />
          <Detail icon={Timer} label="Tempo M.O." value={`${receita.tempo_preparo_mao_obra || 0} min`} />
          <Detail icon={Wheat} label="Ingredientes" value={receita.total_ingredientes || 0} />
          <Detail icon={Layers} label="Sub-receitas" value={receita.total_sub_receitas || 0} />
          <Detail icon={Package} label="Embalagens" value={receita.total_embalagens || 0} />
        </dl>
        <div className="recipe-metrics grid min-w-0 gap-x-2 gap-y-3 rounded-xl bg-primary/[0.055] px-3.5 py-3 dark:bg-primary/10 sm:px-4">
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
            {isLoadingDetalhes && !isSubReceita && hasPrice ? <Skeleton className="h-5 w-16" /> :
              <span className={cn(moneyClass, isSubReceita || !hasPrice || !markupDetalhes ? 'text-muted-foreground' : profitColor(lucroLiquido))}>
                {isSubReceita || !hasPrice || !markupDetalhes ? '—' : formatMoney(lucroLiquido)}
              </span>}
          </Metric>
        </div>
        <dl className="recipe-costs grid min-w-0 gap-x-4 gap-y-3 border-t border-border/70 pt-4">
          <div className="min-w-0">
            <dt className="text-[13px] text-muted-foreground">Custo total</dt>
            <dd className="mt-0.5 break-words text-base font-semibold tabular-nums">{formatMoney(custoTotal)}</dd>
            {custoTotal > 0 && (
              <div className="recipe-cost-bar mt-1.5 flex h-1.5 max-w-44 overflow-hidden rounded-full" aria-hidden="true">
                {costs.map(({ label, value, color }) => value > 0 && (
                  <span key={label} className={color} style={{ width: `${value / custoTotal * 100}%` }} />
                ))}
              </div>
            )}
          </div>
          {costs.map(({ label, value, color }) => <Detail key={label} label={label} value={formatMoney(value)} color={color} />)}
        </dl>
      </div>
      {deleteOpen && <Suspense fallback={null}><ExcluirReceitaModal receitaId={receita.id} nome={receita.nome}
        onClose={() => setDeleteOpen(false)} onDeleted={onDelete} /></Suspense>}
      {previewOpen && <Suspense fallback={null}><ReceitaPreviewModal receita={receitaCompleta}
        open={previewOpen} onOpenChange={setPreviewOpen} /></Suspense>}
    </article>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0 [overflow-wrap:anywhere]"><div className="mb-0.5 text-[13px] text-muted-foreground">{label}</div>{children}</div>;
}

function Detail({ label, value, icon: Icon, color }: { label: string; value: string | number; icon?: LucideIcon; color?: string }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <dt className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        {color && <span className={cn('h-2 w-2 shrink-0 rounded-full', color)} aria-hidden="true" />}
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-medium tabular-nums text-foreground sm:text-[15px]">{value}</dd>
    </div>
  );
}
