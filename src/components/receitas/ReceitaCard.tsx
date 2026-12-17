import type { MarkupDetalhado } from '@/types/configurations';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { formatMoney } from '@/lib/business-region';
import { useState, useEffect, lazy, Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button, type ButtonProps } from '@/components/ui/button';
import type { LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Edit, Trash2, Download, Eye, Package, Copy, Clock, Users, Layers, BoxSelect, Tag, TrendingUp } from 'lucide-react';
import { useReceitas } from '@/hooks/useReceitas';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useExportReceitaPDF } from '@/hooks/useExportReceitaPDF';
import { supabase } from '@/integrations/supabase/client';

import type { ReceitaResumo, ReceitaCompleta } from '@/types/receitas';
import { RecipeCmvValue, RecipeCmvLimit } from './RecipeCmv';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { sheetBaseCost } from '@/lib/markupMath';
import { cn } from '@/lib/utils';

const ReceitaPreviewModal = lazy(() => import('./ReceitaPreviewModal').then(m => ({ default: m.ReceitaPreviewModal })));
const ExcluirReceitaModal = lazy(() => import('./ExcluirReceitaModal').then(m => ({ default: m.ExcluirReceitaModal })));

interface ReceitaCardProps {
  receita: ReceitaResumo;
  onEdit: (receita: ReceitaResumo) => void;
  onDelete: () => void;
  preloadedDetalhes?: MarkupDetalhado | null;
  isLoadingPreloaded?: boolean;
}

const ActionButton = ({ icon: Icon, title, onClick, disabled, variant = "ghost" }: { icon: LucideIcon; title: string; onClick?: ButtonProps['onClick']; disabled?: boolean; variant?: ButtonProps['variant'] }) => { usePortugalTranslation(); return (
  <TooltipProvider delayDuration={200}>
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={variant}
          size="icon"
          className="h-10 w-10 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground sm:h-9 sm:w-9"
          onClick={onClick}
          disabled={disabled}
          aria-label={title}
        >
          <Icon className="h-4 w-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom"><p className="text-xs">{title}</p></TooltipContent>
    </Tooltip>
  </TooltipProvider>
); };

export function ReceitaCard({ receita, onEdit, onDelete, preloadedDetalhes, isLoadingPreloaded }: ReceitaCardProps) {
  usePortugalTranslation();
  const { fetchReceitaCompleta, duplicarReceita } = useReceitas();
  const { user } = useAuth();
  const { exportarReceitaPDF, exporting: exportingPDF } = useExportReceitaPDF();
  const [fallbackDetalhes, setMarkupDetalhes] = useState<MarkupDetalhado>(null);
  const markupDetalhes = preloadedDetalhes !== undefined ? preloadedDetalhes : fallbackDetalhes;
  const [previewOpen, setPreviewOpen] = useState(false);
  const [receitaCompleta, setReceitaCompleta] = useState<ReceitaCompleta | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [loadingFallback, setIsLoadingDetalhes] = useState(true);
  const isLoadingDetalhes = preloadedDetalhes !== undefined ? !!isLoadingPreloaded : loadingFallback;

  const [deleteOpen, setDeleteOpen] = useState(false);

  const custoTotal = (receita.custo_ingredientes || 0) + 
                     (receita.custo_embalagens || 0) + 
                     (receita.custo_mao_obra || 0) + 
                     (receita.custo_sub_receitas || 0);

  const custoBase = sheetBaseCost(custoTotal, receita.rendimento_valor, receita.markup?.tipo === 'sub_receita');
  const lucroBruto = receita.preco_venda - custoBase;

  // Use preloaded data if available, otherwise fallback to individual fetch
  useEffect(() => {
    if (preloadedDetalhes !== undefined) return;
    
    // Fallback: fetch individually
    const carregarMarkupDetalhes = async () => {
      if (!receita.markup?.nome || !user) {
        setMarkupDetalhes(null);
        setIsLoadingDetalhes(false);
        return;
      }
      const configKey = `markup_${receita.markup.nome.toLowerCase().replace(/\s+/g, '_')}`;
      const { data } = await supabase
        .from('user_configurations')
        .select('configuration')
        .eq('user_id', user.id)
        .eq('type', configKey)
        .maybeSingle();
      if (data?.configuration) {
        setMarkupDetalhes(data.configuration as MarkupDetalhado);
      } else {
        setMarkupDetalhes(null);
      }
      setIsLoadingDetalhes(false);
    };
    carregarMarkupDetalhes();
  }, [receita.markup?.nome, user, preloadedDetalhes]);

  const calcularLucroLiquido = () => {
    if (!markupDetalhes || !receita.markup) return 0;
    const valorEmRealBloco = markupDetalhes.valorEmReal || 0;
    const gastosReais = receita.preco_venda * ((markupDetalhes.gastoSobreFaturamento || 0) / 100);
    const impostosReais = receita.preco_venda * ((markupDetalhes.impostos || 0) / 100);
    const taxasReais = receita.preco_venda * ((markupDetalhes.taxas || 0) / 100);
    const comissoesReais = receita.preco_venda * ((markupDetalhes.comissoes || 0) / 100);
    const outrosReais = receita.preco_venda * ((markupDetalhes.outros || 0) / 100);
    const totalCustosIndiretos = gastosReais + impostosReais + taxasReais + comissoesReais + outrosReais;
    const custosDirectosCompletos = custoBase + valorEmRealBloco;
    return receita.preco_venda - custosDirectosCompletos - totalCustosIndiretos;
  };

  const lucroLiquido = calcularLucroLiquido();

  const isSubReceita = receita.markup?.tipo === 'sub_receita';

  const hasPrice = receita.preco_venda > 0;
  const cmvProps = { cost: custoBase, price: receita.preco_venda, markup: receita.markup,
    details: markupDetalhes, loading: isLoadingDetalhes,
    valueClassName: 'break-words text-base font-semibold tabular-nums sm:text-lg' };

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
    <Card className="min-w-0 overflow-hidden rounded-xl border-border/70 shadow-none transition-colors hover:border-primary/30">
      <CardContent className="space-y-3 p-3 sm:p-4">
        {/* Header row */}
        <div className="flex min-w-0 flex-wrap items-start gap-2.5 sm:items-center sm:gap-3">
          {/* Number badge */}
          <div className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 px-2 text-primary">
            <span className="text-sm font-semibold tabular-nums">{receita.numero_sequencial}</span>
          </div>

          {/* Title & meta */}
          <div className="flex-1 min-w-0">
            <h3 className="break-words text-base font-semibold leading-tight">{receita.nome}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              {receita.tipo_produto?.nome && (
                <Badge variant="secondary" className="text-[11px] font-medium bg-accent/10 text-accent border-accent/20 gap-1">
                  <Tag className="h-3 w-3" />
                  {receita.tipo_produto.nome}
                </Badge>
              )}
              {isSubReceita && (
                <Badge className="text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 gap-1" variant="outline">
                  <Package className="h-3 w-3" />
                  Sub-receita
                </Badge>
              )}
              {receita.markup?.nome && !isSubReceita && (
                <Badge variant="outline" className="text-[11px] font-medium bg-primary/5 text-primary border-primary/20 gap-1">
                  <TrendingUp className="h-3 w-3" />
                  {receita.markup.nome}
                </Badge>
              )}
              <span className="text-xs text-muted-foreground">
                Rend: {receita.rendimento_valor || 0} {receita.rendimento_unidade || 'un'}
              </span>
            </div>
          </div>

          {/* Actions — full width row on mobile */}
          <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-0.5 sm:w-auto">
            <ActionButton icon={Download} title="Baixar PDF" onClick={handleDownloadPDF} disabled={exportingPDF} />
            <ActionButton icon={Eye} title="Visualizar" onClick={handleOpenPreview} disabled={loadingPreview} />
            <ActionButton icon={Edit} title="Editar" onClick={() => onEdit(receita)} />
            <ActionButton icon={Copy} title="Duplicar" onClick={handleDuplicate} disabled={duplicating} />
            <ActionButton icon={Trash2} title={localizeText("Excluir")} onClick={() => setDeleteOpen(true)} />
            {deleteOpen && <Suspense fallback={null}><ExcluirReceitaModal receitaId={receita.id} nome={receita.nome}
              onClose={() => setDeleteOpen(false)} onDeleted={onDelete} /></Suspense>}
          </div>
        </div>

        {/* Stats pills row */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <StatPill icon={Clock} label="Tempo" value={`${receita.tempo_preparo_total || 0} min`} />
          <StatPill icon={Users} label="M.O." value={`${receita.tempo_preparo_mao_obra || 0} min`} />
          <StatPill label="Ingredientes" value={receita.total_ingredientes || 0} />
          <StatPill icon={Layers} label="Sub-rec." value={receita.total_sub_receitas || 0} />
          <StatPill icon={BoxSelect} label="Embal." value={receita.total_embalagens || 0} />
        </div>

        {/* Main pricing metrics */}
        <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-3 border-t border-border/70 pt-3 sm:grid-cols-3 xl:grid-cols-6">
          <FinancialCell label="Custo Total" value={custoTotal} highlight />
          <div className="min-w-0">
            <div className="mb-0.5 text-xs text-muted-foreground">Preço Venda</div>
            <div className="break-words text-base font-semibold tabular-nums sm:text-lg">{formatMoney(receita.preco_venda)}</div>
          </div>
          <div className="min-w-0">
            <div className="mb-0.5 text-xs text-muted-foreground">CMV</div>
            <RecipeCmvValue {...cmvProps} />
          </div>
          <div className="min-w-0">
            <div className="mb-0.5 text-xs text-muted-foreground">CMV máximo</div>
            <RecipeCmvLimit {...cmvProps} />
          </div>
          <div className="min-w-0">
            <div className="mb-0.5 text-xs text-muted-foreground">Lucro Bruto</div>
            <div className={cn(
              "break-words text-base font-semibold tabular-nums sm:text-lg",
              isSubReceita || !hasPrice ? 'text-muted-foreground' : lucroBruto > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
            )}>
              {isSubReceita || !hasPrice ? '—' : `${formatMoney(lucroBruto)}`}
            </div>
          </div>
          <div className="min-w-0">
            <div className="mb-0.5 text-xs text-muted-foreground">Lucro Líquido</div>
            {isLoadingDetalhes && !isSubReceita && hasPrice ? (
              <Skeleton className="h-5 w-20" />
            ) : (
              <div className={cn(
                "break-words text-base font-semibold tabular-nums sm:text-lg",
                isSubReceita || !hasPrice ? 'text-muted-foreground' : !markupDetalhes ? 'text-muted-foreground' : lucroLiquido > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
              )}>
                {isSubReceita || !hasPrice ? '—' : markupDetalhes ? `${formatMoney(lucroLiquido)}` : '—'}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t border-border/60 pt-2.5 text-xs">
          <CostDetail label="Mão de Obra" value={receita.custo_mao_obra || 0} />
          <CostDetail label="Matéria-Prima" value={receita.custo_ingredientes || 0} />
          <CostDetail label="Embalagem" value={receita.custo_embalagens || 0} />
        </div>
      </CardContent>

      {previewOpen && <Suspense fallback={null}><ReceitaPreviewModal
        receita={receitaCompleta}
        open={previewOpen}
        onOpenChange={setPreviewOpen}
      /></Suspense>}
    </Card>
  );
}

function StatPill({ icon: Icon, label, value }: { icon?: import('lucide-react').LucideIcon; label: string; value: string | number }) {
  usePortugalTranslation();
  return (
    <div className="flex items-center gap-1.5 text-xs">
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

function FinancialCell({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  usePortugalTranslation();
  return (
    <div className="min-w-0">
      <div className="mb-0.5 text-xs text-muted-foreground">{label}</div>
      <div className={cn("break-words text-base font-semibold tabular-nums sm:text-lg", highlight && "text-primary")}>
        {formatMoney(value)}
      </div>
    </div>
  );
}

function CostDetail({ label, value }: { label: string; value: number }) {
  usePortugalTranslation();
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{formatMoney(value)}</span>
    </span>
  );
}
