import type { SubReceitaSelecionavel } from '@/types/receitas';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { formatMoney } from '@/lib/business-region';
import { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Trash2, Search, Info, Package } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { NumericInput } from '@/components/ui/numeric-input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

import type { ReceitaCompleta } from '@/types/receitas';

interface TempSubReceita {
  id: string;
  sub_receita_id: string;
  quantidade: number;
  sub_receita: SubReceitaSelecionavel;
}

interface SubReceitasTabProps {
  receita?: ReceitaCompleta;
  onUpdate?: () => void;
  mode: 'create' | 'edit';
  tempSubReceitas?: TempSubReceita[];
  onAddTemp?: (subReceita: SubReceitaSelecionavel, quantidade: number) => void;
  onRemoveTemp?: (id: string) => void;
  onUpdateQuantidadeTemp?: (id: string, quantidade: number) => void;
  prefetchedSubReceitas?: SubReceitaSelecionavel[];
  hasSubReceitaMarkup?: boolean;
}

export function SubReceitasTab({ 
  receita, 
  onUpdate, 
  mode, 
  tempSubReceitas = [], 
  onAddTemp, 
  onRemoveTemp,
  onUpdateQuantidadeTemp,
  prefetchedSubReceitas,
  hasSubReceitaMarkup = true
}: SubReceitasTabProps) {
  usePortugalTranslation();
  const [search, setSearch] = useState('');
  const [suggestionLimit, setSuggestionLimit] = useState(20);
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (prefetchedSubReceitas || []).filter(item =>
      !(mode === 'edit' && item.id === receita?.id) && (!term || item.nome.toLowerCase().includes(term))
    );
  }, [search, prefetchedSubReceitas, mode, receita?.id]);
  const receitas = matches.slice(0, suggestionLimit);

  const handleAddSubReceita = (subReceita: SubReceitaSelecionavel) => {
    onAddTemp?.(subReceita, 1);
    setSearch('');
    toast.success('Sub-receita adicionada');
  };

  const handleRemoveSubReceita = (id: string) => {
    onRemoveTemp?.(id);
    toast.success('Sub-receita removida');
  };

  const handleUpdateQuantidade = (id: string, quantidade: number) => {
    onUpdateQuantidadeTemp?.(id, quantidade);
  };

  const subReceitas = mode === 'create' ? tempSubReceitas : tempSubReceitas;

  const total = subReceitas.reduce((sum, sr) => {
    if (!sr.sub_receita) return sum;
    const custoUnitario = sr.sub_receita.rendimento_valor && sr.sub_receita.rendimento_valor > 0
      ? sr.sub_receita.preco_venda / sr.sub_receita.rendimento_valor
      : sr.sub_receita.preco_venda;
    return sum + (custoUnitario * sr.quantidade);
  }, 0);

  return (
    <div className="space-y-5">
      {/* Card explicativo - apenas quando não há markup configurado */}
      {!hasSubReceitaMarkup && (
        <Card className="overflow-hidden rounded-xl border-border/70 shadow-none border-amber-500/50">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <Info className="h-5 w-5 text-amber-600 mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <h4 className="font-semibold text-amber-900 dark:text-amber-100 mb-1">
                  Nenhum Markup de Sub-receitas Configurado
                </h4>
                <p className="text-sm text-amber-800 dark:text-amber-200 mb-3">
                  Para usar sub-receitas, você precisa:
                </p>
                <ol className="text-sm text-amber-800 dark:text-amber-200 list-decimal list-inside space-y-1">
                  <li>Ir para a página <strong>{localizeText("Precificação")}</strong></li>
                  <li>Criar um <strong>Markup de Sub-receitas</strong></li>
                  <li>Voltar às suas receitas e selecionar esse markup nas receitas que deseja usar como sub-receitas</li>
                  <li>Finalizar essas receitas (status "Finalizada")</li>
                </ol>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {hasSubReceitaMarkup && (
        <Card className="rounded-xl border-border/70 shadow-none">
          <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setSuggestionLimit(20); }}
                placeholder="Filtrar sub-receitas pelo nome..."
                className="pl-9"
              />
            </div>
          </div>

          {matches.length > receitas.length && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{receitas.length} de {matches.length} {localizeText("resultados. Busque pelo nome.")}</span>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setSuggestionLimit(limit => limit + 20)}>Mostrar mais</Button>
            </div>
          )}
          {receitas.length > 0 && (
            <div className="max-h-72 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70 bg-card">
              {receitas.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 p-3 sm:px-4 hover:bg-muted/35 cursor-pointer transition-colors"
                  onClick={() => handleAddSubReceita(r)}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Badge variant="secondary" className="shrink-0 bg-primary/10 text-primary">
                      <Package className="h-3 w-3 mr-1" />
                      Sub
                    </Badge>
                    <div className="min-w-0">
                      <p className="break-words font-medium">{r.nome}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatMoney(r.preco_venda)} / {r.rendimento_unidade || 'un'}
                      </p>
                    </div>
                  </div>
                  <Button size="sm" variant="outline" className="min-h-11 shrink-0">
                    <Plus className="h-4 w-4 mr-1" />
                    Adicionar
                  </Button>
                </div>
              ))}
            </div>
          )}

          {receitas.length === 0 && search && (
            <div className="text-center py-8 text-muted-foreground border rounded-lg">
              Nenhuma sub-receita encontrada com "{search}"
            </div>
          )}
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden rounded-xl border-border/70 shadow-none">
        <CardContent className="p-4 sm:p-6">
      {subReceitas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
          Nenhuma sub-receita adicionada
        </div>
      ) : (
          <div className="space-y-4">
          <div className="flex justify-end">
            <Badge variant="secondary" className="bg-primary/10 text-primary text-base px-4 py-2">
              Total: {formatMoney(total)}
            </Badge>
          </div>
          {/* Mobile cards */}
          <div className="recipe-compact space-y-2">
            {subReceitas.map((subReceita) => {
              if (!subReceita.sub_receita) return null;
              const custoUnitario = subReceita.sub_receita.rendimento_valor && subReceita.sub_receita.rendimento_valor > 0
                ? subReceita.sub_receita.preco_venda / subReceita.sub_receita.rendimento_valor
                : subReceita.sub_receita.preco_venda;
              const custoTotal = custoUnitario * subReceita.quantidade;
              const unidade = subReceita.sub_receita.rendimento_unidade || 'un';
              return (
                <div key={subReceita.id} className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-sm flex-1">{subReceita.sub_receita.nome}</p>
                    <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Remover ${subReceita.sub_receita?.nome || 'sub-receita'}`} onClick={() => handleRemoveSubReceita(subReceita.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <NumericInput
                      value={subReceita.quantidade}
                      onChange={(e) => handleUpdateQuantidade(subReceita.id, Number(e.target.value))}
                      className="w-24 text-right"
                      min={0}
                      step={0.01}
                    />
                    <span className="text-xs text-muted-foreground">{unidade}</span>
                    <span className="ml-auto text-sm font-semibold">{formatMoney(custoTotal)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Unit: {formatMoney(custoUnitario, { minimumFractionDigits: 4, maximumFractionDigits: 4 })}</p>
                </div>
              );
            })}
          </div>

          <Table className="recipe-wide-table recipe-component-table">
            <TableHeader>
              <TableRow>
                <TableHead>Sub-receita</TableHead>
                <TableHead>Unidade</TableHead>
                <TableHead className="w-36 text-right">Quantidade</TableHead>
                <TableHead className="w-36 whitespace-nowrap text-right">Custo Unit.</TableHead>
                <TableHead className="w-36 whitespace-nowrap text-right">Custo Total</TableHead>
                <TableHead className="w-14"><span className="sr-only">Ações</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {subReceitas.map((subReceita) => {
                if (!subReceita.sub_receita) return null;
                
                const custoUnitario = subReceita.sub_receita.rendimento_valor && subReceita.sub_receita.rendimento_valor > 0
                  ? subReceita.sub_receita.preco_venda / subReceita.sub_receita.rendimento_valor
                  : subReceita.sub_receita.preco_venda;
                const custoTotal = custoUnitario * subReceita.quantidade;
                const unidade = subReceita.sub_receita.rendimento_unidade || 'un';

                return (
                  <TableRow key={subReceita.id}>
                    <TableCell>{subReceita.sub_receita.nome}</TableCell>
                    <TableCell>{unidade}</TableCell>
                    <TableCell className="text-right">
                      <NumericInput
                        value={subReceita.quantidade}
                        onChange={(e) => handleUpdateQuantidade(subReceita.id, Number(e.target.value))}
                        className="ml-auto w-24 text-right tabular-nums"
                        min={0}
                        step={0.01}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatMoney(custoUnitario, { minimumFractionDigits: 4, maximumFractionDigits: 4 })}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatMoney(custoTotal)}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remover ${subReceita.sub_receita?.nome || 'sub-receita'}`} onClick={() => handleRemoveSubReceita(subReceita.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
        </CardContent>
      </Card>
    </div>
  );
}
