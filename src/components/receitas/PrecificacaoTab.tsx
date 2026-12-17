import type { ReceitaFormData, AlterarReceitaForm, ReceitaEmEdicao } from '@/types/receitas';
import type { Markup, MarkupDetalhado } from '@/types/configurations';
import { errorMessage } from '@/lib/errors';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { formatMoney } from '@/lib/business-region';
import { useState, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { calcularDadosReceita } from '@/lib/receitasData';
import { RecipeCmvValue, RecipeCmvLimit } from './RecipeCmv';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NumericInputPtBr } from '@/components/ui/numeric-input-ptbr';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { MarkupCard } from './MarkupCard';
import { MarkupCardTransition } from './MarkupCardTransition';

import { toast } from 'sonner';
import { Info, AlertTriangle, ChevronDown, Check, TrendingUp, Package, DollarSign, Weight, Scale, Calculator, PieChart } from 'lucide-react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { sheetBaseCost, isValidMarkupPercentageTotal, sumMarkupPercentages } from '@/lib/markupMath';

interface PrecificacaoTabProps {
  mode?: 'create' | 'edit';
  receita: ReceitaEmEdicao;
  formData: ReceitaFormData;
  onFormChange: AlterarReceitaForm;
  onUpdate?: () => Promise<void>;
}

export function PrecificacaoTab({ receita, formData, onFormChange }: PrecificacaoTabProps) {
  usePortugalTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const dados = calcularDadosReceita(receita || {});
  const custoTotal = dados.custo_ingredientes + dados.custo_embalagens + dados.custo_mao_obra + dados.custo_sub_receitas;
  const [markups, setMarkups] = useState<Markup[]>([]);
  const [markupSubReceita, setMarkupSubReceita] = useState<Markup | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const { data: markupConfigsMap = {}, isPending: isLoadingConfigs } = useQuery({
    queryKey: ['receitas-markup-configs', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('user_configurations')
        .select('type, configuration').eq('user_id', user!.id).ilike('type', 'markup_%');
      if (error) throw error;
      return Object.fromEntries((data || []).map(item => [item.type, item.configuration])) as Record<string, MarkupDetalhado>;
    },
    enabled: !!user,
    staleTime: 10_000,
    retry: false,
  });

  const loadMarkups = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase.from('markups')
        .select('*').eq('user_id', user.id).eq('ativo', true);
      if (error) throw error;
      setMarkups((data || []).filter(m => m.tipo === 'normal'));
      setMarkupSubReceita((data || []).find(m => m.tipo === 'sub_receita') ?? null);
    } catch (error: unknown) {
      console.error('Erro ao carregar markups:', error);
      toast.error('Erro ao carregar markups');
    }
  }, [user]);

  useEffect(() => { void loadMarkups(); }, [loadMarkups]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('receita-markups-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'markups', filter: `user_id=eq.${user.id}` }, () => {
        void loadMarkups();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_configurations', filter: `user_id=eq.${user.id}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['receitas-markup-configs', user.id] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, loadMarkups, queryClient]);

  // Only write the derived preparation price when it actually changes.
  useEffect(() => {
    if (markupSubReceita && formData.markup_id === markupSubReceita.id &&
        !Object.is(formData.preco_venda, custoTotal)) {
      onFormChange('preco_venda', custoTotal);
    }
  }, [markupSubReceita, formData.markup_id, formData.preco_venda, custoTotal, onFormChange]);

  const handleSelectMarkup = async (markupId: string) => {
    const allMarkups = markupSubReceita ? [markupSubReceita, ...markups] : markups;
    const markup = allMarkups.find(m => m.id === markupId);
    if (!markup || !user) {
      toast.error('Erro: Markup ou usuário não encontrado');
      return;
    }

    setIsApplying(true);
    setSelectorOpen(false);

    try {
      const configKey = `markup_${markup.nome.toLowerCase().replace(/\s+/g, '_')}`;
      const { data } = await supabase
        .from('user_configurations')
        .select('configuration')
        .eq('user_id', user.id)
        .eq('type', configKey)
        .maybeSingle();

      const detalhes = data?.configuration as MarkupDetalhado;
      const valorEmReal = detalhes?.valorEmReal ?? 0;

      const totalPercentuais = markup.tipo === 'sub_receita'
        ? 0
        : detalhes
          ? sumMarkupPercentages(
              detalhes.gastoSobreFaturamento,
              detalhes.impostos,
              detalhes.taxas,
              detalhes.comissoes,
              detalhes.outros,
              detalhes.lucroDesejado ?? markup.margem_lucro,
            )
          : sumMarkupPercentages(
              markup.gasto_sobre_faturamento,
              markup.encargos_sobre_venda,
              markup.margem_lucro,
            );

      if (markup.tipo !== 'sub_receita' && !isValidMarkupPercentageTotal(totalPercentuais)) {
        toast.error(
          `Este bloco soma ${totalPercentuais.toFixed(2).replace('.', ',')}%. Corrija o markup para ficar abaixo de 100% antes de usá-lo.`,
        );
        return;
      }

      onFormChange('markup_id', markupId);
      onFormChange('markup_tipo', markup.tipo);

      let custoBase: number;
      if (markup.tipo !== 'sub_receita' && receita.rendimento_valor && receita.rendimento_valor > 0) {
        custoBase = custoTotal / receita.rendimento_valor;
      } else {
        custoBase = custoTotal;
      }

      let precoVenda: number;
      if (valorEmReal > 0) {
        const baseCalculo = custoBase + valorEmReal;
        const divisor = 1 - (totalPercentuais / 100);
        precoVenda = baseCalculo / divisor;
      } else {
        precoVenda = custoBase * markup.markup_ideal;
      }

      if (markup.tipo === 'sub_receita') {
        onFormChange('preco_venda', precoVenda);
        toast.success('Markup de sub-receitas selecionado!', { duration: 3000 });
      } else {
        toast.success('Markup selecionado!');
      }
    } catch (error: unknown) {
      console.error('Erro ao salvar markup:', error);
      toast.error('Erro ao salvar o markup: ' + errorMessage(error));
    } finally {
      setIsApplying(false);
    }
  };

  const isMarkupSubReceitaAtual = formData.markup_id && markupSubReceita && formData.markup_id === markupSubReceita.id;

  const precoKg = formData.peso_unitario > 0
    ? (formData.preco_venda / formData.peso_unitario) * 1000 
    : 0;

  const ingredientesResumo = receita?.ingredientes ?? [];
  const embalagensResumo = receita?.embalagens ?? [];
  const maoObraResumo = receita?.mao_obra ?? [];
  const subReceitasResumo = receita?.sub_receitas ?? [];

  const custoIngredientes = ingredientesResumo.reduce((sum: number, i) => {
    if (!i.produto) return sum;
    const cu = i.produto.unidade_uso 
      ? i.produto.custo_unitario / (i.produto.fator_conversao || 1)
      : i.produto.custo_unitario;
    return sum + (cu * i.quantidade);
  }, 0);
  const custoEmbalagens = embalagensResumo.reduce((sum: number, e) => {
    if (!e.produto) return sum;
    const cu = e.produto.unidade_uso 
      ? e.produto.custo_unitario / (e.produto.fator_conversao || 1)
      : e.produto.custo_unitario;
    return sum + (cu * e.quantidade);
  }, 0);
  const custoMaoObra = maoObraResumo.reduce((sum: number, m) => sum + m.valor_total, 0);
  const custoSubReceitas = subReceitasResumo.reduce((sum: number, s) => {
    if (!s.sub_receita) return sum;
    const cu = s.sub_receita.rendimento_valor && s.sub_receita.rendimento_valor > 0
      ? s.sub_receita.preco_venda / s.sub_receita.rendimento_valor
      : s.sub_receita.preco_venda;
    return sum + (cu * s.quantidade);
  }, 0);

  const allMarkups = markupSubReceita ? [markupSubReceita, ...markups] : markups;
  const selectedMarkup = allMarkups.find(m => m.id === formData.markup_id);
  const hasNoMarkups = allMarkups.length === 0;

  return (
    <div className="space-y-6">
      {/* Cost Summary */}
      <Card className="overflow-hidden rounded-xl border-border/70 shadow-none">
        <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
          <CardTitle className="text-base font-display">Resumo de Custos</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
          <div className="recipe-cost-grid grid grid-cols-2 gap-3">
            <CostItem label="Ingredientes" value={custoIngredientes} />
            <CostItem label="Embalagens" value={custoEmbalagens} />
            <CostItem label="Mão de Obra" value={custoMaoObra} />
            <CostItem label="Sub-receitas" value={custoSubReceitas} />
            <CostItem label="Total" value={custoTotal} highlight />
          </div>
        </CardContent>
      </Card>

      {/* Price / Weight inputs */}
      <Card className="rounded-xl border-border/70 shadow-none">
        <CardContent className="recipe-price-grid grid grid-cols-1 gap-5 p-4 sm:p-6">
          <div className="min-w-0 space-y-2">
            <label htmlFor="receita-preco-venda" className="flex items-center gap-2 text-sm font-medium">
              <DollarSign className="h-4 w-4 text-primary" aria-hidden="true" />
              Preço de Venda (un.)
            </label>
            <NumericInputPtBr
              id="receita-preco-venda"
              tipo="valor"
              value={formData.preco_venda || 0}
              onChange={(value) => onFormChange('preco_venda', value)}
              disabled={isMarkupSubReceitaAtual}
              className={cn("min-h-12 !text-lg font-semibold tabular-nums", isMarkupSubReceitaAtual ? 'text-muted-foreground cursor-not-allowed' : 'text-primary')}
              placeholder={formatMoney(0)}
            />
            {isMarkupSubReceitaAtual && <p className="text-xs text-muted-foreground">Calculado automaticamente pelo markup</p>}
          </div>
          <div className="min-w-0 space-y-2">
            <label htmlFor="receita-peso-unitario" className="flex items-center gap-2 text-sm font-medium">
              <Weight className="h-4 w-4 text-primary" aria-hidden="true" />
              Peso Unitário (g)
            </label>
            <NumericInputPtBr
              id="receita-peso-unitario"
              tipo="quantidade_continua"
              value={formData.peso_unitario || 0}
              onChange={(value) => onFormChange('peso_unitario', value)}
              className="min-h-12 !text-lg font-semibold tabular-nums"
              placeholder="0"
            />
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Scale className="h-4 w-4 text-primary" aria-hidden="true" />
              Preço por KG
            </div>
            <p className="flex min-h-12 items-center break-words rounded-xl bg-muted/35 px-4 text-xl font-semibold tabular-nums text-primary">
              {formatMoney(precoKg)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Custo Unitário & CMV */}
      {(() => {
        const rendimento = formData.rendimento_valor || receita?.rendimento_valor || 0;
        const isSubReceita = selectedMarkup?.tipo === 'sub_receita';
        const custoUnitario = sheetBaseCost(custoTotal, rendimento, isSubReceita);
        const details = selectedMarkup
          ? markupConfigsMap[`markup_${selectedMarkup.nome.toLowerCase().replace(/\s+/g, '_')}`] ?? null : null;
        const cmvProps = { cost: custoUnitario, price: formData.preco_venda || 0, markup: selectedMarkup,
          details, loading: isLoadingConfigs, valueClassName: 'break-words text-2xl font-semibold tabular-nums' };

        return (
          <Card className="rounded-xl border-border/70 bg-primary/[0.025] shadow-none">
            <CardContent className="recipe-price-grid grid grid-cols-1 gap-5 p-4 sm:p-6">
              <div className="min-w-0 space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Calculator className="h-4 w-4 text-primary" aria-hidden="true" /> Custo Unitário
                </div>
                <p className="break-words text-2xl font-semibold tabular-nums text-foreground">{formatMoney(custoUnitario)}</p>
                {!isSubReceita && rendimento > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Rendimento: {rendimento} {formData.rendimento_unidade || receita?.rendimento_unidade || 'un'}
                  </p>
                )}
              </div>
              <div className="min-w-0 space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <PieChart className="h-4 w-4 text-primary" aria-hidden="true" /> CMV
                </div>
                <RecipeCmvValue {...cmvProps} />
              </div>
              <div className="min-w-0 space-y-2">
                <div className="text-sm font-medium text-muted-foreground">CMV máximo</div>
                <RecipeCmvLimit {...cmvProps} />
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Markup Selector */}
      <Card className="overflow-hidden rounded-xl border-border/70 shadow-none">
        <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <TrendingUp className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base font-display">Markup da Receita *</CardTitle>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
          {hasNoMarkups ? (
            <div className="text-center py-8 text-muted-foreground border border-dashed border-border/60 rounded-2xl">
              <AlertTriangle className="h-10 w-10 mx-auto mb-3 text-amber-500/70" />
              <p className="font-semibold text-sm">Nenhum markup configurado</p>
              <p className="text-xs mt-1 text-muted-foreground">{localizeText("Vá para a aba Precificação para criar seus markups.")}</p>
            </div>
          ) : (
            <>
              {/* Custom markup selector */}
              <Popover open={selectorOpen} onOpenChange={setSelectorOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-label="Markup da Receita"
                    aria-required="true"
                    className={cn(
                      "w-full justify-between h-auto py-3 px-4 rounded-xl border-border/60",
                      "hover:bg-muted/50 transition-all",
                      selectedMarkup && "border-primary/30 bg-primary/[0.03]"
                    )}
                  >
                    {selectedMarkup ? (
                      <div className="flex min-w-0 items-center gap-3">
                        <div className={cn(
                          "h-9 w-9 rounded-xl flex items-center justify-center flex-shrink-0",
                          selectedMarkup.tipo === 'sub_receita'
                            ? "bg-emerald-500/10 text-emerald-600"
                            : "bg-primary/10 text-primary"
                        )}>
                          {selectedMarkup.tipo === 'sub_receita' 
                            ? <Package className="h-4 w-4" /> 
                            : <TrendingUp className="h-4 w-4" />
                          }
                        </div>
                        <div className="min-w-0 text-left whitespace-normal">
                          <div className="break-words font-semibold text-sm">{selectedMarkup.nome}</div>
                          <div className="text-xs text-muted-foreground">
                            {selectedMarkup.tipo === 'sub_receita' 
                              ? 'Sub-receita • Preço = Custo' 
                              : `Markup ${selectedMarkup.markup_ideal.toFixed(4)} • ${selectedMarkup.periodo} meses`
                            }
                          </div>
                        </div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground text-sm">Selecione um markup...</span>
                    )}
                    <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0 ml-2" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent data-command-popover="" className="w-[var(--radix-popover-trigger-width)] p-2 rounded-xl" align="start">
                  <div className="space-y-1">
                    {markupSubReceita && (
                      <MarkupOption
                        markup={markupSubReceita}
                        isSelected={formData.markup_id === markupSubReceita.id}
                        onSelect={() => handleSelectMarkup(markupSubReceita.id)}
                        type="sub_receita"
                      />
                    )}
                    {markupSubReceita && markups.length > 0 && (
                      <div className="border-t border-border/40 my-1.5" />
                    )}
                    {markups.map((m) => (
                      <MarkupOption
                        key={m.id}
                        markup={m}
                        isSelected={formData.markup_id === m.id}
                        onSelect={() => handleSelectMarkup(m.id)}
                        type="normal"
                      />
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              {/* Warning if no markup selected */}
              {!formData.markup_id && (
                <div className="flex items-center gap-3 p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40 rounded-xl">
                  <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0" />
                  <p className="text-sm text-amber-700 dark:text-amber-300">{localizeText("Selecione um markup para salvar a receita.")}</p>
                </div>
              )}

              {/* Sub-recipe info */}
              {isMarkupSubReceitaAtual && (
                <div className="flex items-start gap-3 p-4 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/30 rounded-xl">
                  <Info className="h-4 w-4 text-emerald-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <h4 className="font-semibold text-sm text-emerald-900 dark:text-emerald-100">Sub-receita</h4>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                      O preço de venda é igual ao custo total. Esta receita ficará disponível para uso dentro de outras receitas.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <MarkupCardTransition markupId={selectedMarkup?.id}>
        {selectedMarkup && (
          <MarkupCard
            key={selectedMarkup.id}
            markup={selectedMarkup}
            custoTotal={custoTotal}
            precoVenda={formData.preco_venda || 0}
            isSelected={true}
            onSelect={() => {}}
            alwaysExpanded={true}
            isApplying={isApplying}
            rendimentoValor={formData.rendimento_valor}
            preloadedDetalhes={
              markupConfigsMap[`markup_${selectedMarkup.nome.toLowerCase().replace(/\s+/g, '_')}`] ?? null
            }
            isLoadingPreloaded={isLoadingConfigs}
          />
        )}
      </MarkupCardTransition>
    </div>
  );
}

function CostItem({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  usePortugalTranslation();
  return (
    <div className={cn(
      "min-w-0 rounded-xl p-3.5 sm:p-4",
      highlight ? "bg-primary/10 text-primary" : "bg-muted/35"
    )}>
      <div className={cn(
        "mb-1 text-xs font-medium sm:text-sm",
        highlight ? "text-primary" : "text-muted-foreground"
      )}>
        {label}
      </div>
      <div className={cn("break-words text-base font-semibold tabular-nums sm:text-lg", highlight && "text-primary")}>
        {formatMoney(value)}
      </div>
    </div>
  );
}

function MarkupOption({ markup, isSelected, onSelect, type }: { 
  markup: Markup; isSelected: boolean; onSelect: () => void; type: string
}) {
  usePortugalTranslation();
  return (
    <button
      onClick={onSelect}
      className={cn(
        "w-full flex items-center gap-3 p-3 rounded-lg text-left transition-all",
        "hover:bg-muted/80",
        isSelected && "bg-primary/5 ring-1 ring-primary/20"
      )}
    >
      <div className={cn(
        "h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0",
        type === 'sub_receita'
          ? "bg-emerald-500/10 text-emerald-600"
          : "bg-primary/10 text-primary"
      )}>
        {type === 'sub_receita' ? <Package className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="font-medium text-sm truncate">{markup.nome}</div>
        <div className="text-xs text-muted-foreground">
          {type === 'sub_receita' 
            ? 'Preço = Custo Total' 
            : `Markup ${markup.markup_ideal.toFixed(4)} • ${markup.periodo} meses`
          }
        </div>
      </div>
      {isSelected && (
        <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
          <Check className="h-3 w-3 text-primary-foreground" />
        </div>
      )}
    </button>
  );
}
