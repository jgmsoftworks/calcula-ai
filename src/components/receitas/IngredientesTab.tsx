import type { ProdutoReceita } from '@/types/receitas';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { formatMoney } from '@/lib/business-region';
import { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { NumericInput } from '@/components/ui/numeric-input';
import { Plus, Trash2, Search } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';

import type { ReceitaCompleta } from '@/types/receitas';

interface TempIngrediente {
  id: string;
  produto_id: string;
  quantidade: number;
  produto: ProdutoReceita;
}

interface IngredientesTabProps {
  receita?: ReceitaCompleta;
  onUpdate?: () => void;
  mode: 'create' | 'edit';
  tempIngredientes?: TempIngrediente[];
  onAddTemp?: (produto: ProdutoReceita, quantidade: number) => void;
  onRemoveTemp?: (id: string) => void;
  onUpdateQuantidadeTemp?: (id: string, quantidade: number) => void;
  prefetchedProdutos?: ProdutoReceita[];
}

export function IngredientesTab({ 
  receita, 
  onUpdate, 
  mode, 
  tempIngredientes = [], 
  onAddTemp, 
  onRemoveTemp,
  onUpdateQuantidadeTemp,
  prefetchedProdutos
}: IngredientesTabProps) {
  usePortugalTranslation();
  const [search, setSearch] = useState('');
  const [suggestionLimit, setSuggestionLimit] = useState(20);
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (prefetchedProdutos || []).filter(produto =>
      !term || produto.nome.toLowerCase().includes(term) || produto.codigo_interno?.toString().includes(term)
    );
  }, [search, prefetchedProdutos]);
  const produtos = matches.slice(0, suggestionLimit);

  const handleAddIngrediente = (produto: ProdutoReceita) => {
    const quantidadeInicial = 1;
    onAddTemp?.(produto, quantidadeInicial);
    setSearch('');
    toast.success('Ingrediente adicionado');
  };

  const handleRemoveIngrediente = (id: string) => {
    onRemoveTemp?.(id);
    toast.success('Ingrediente removido');
  };

  const handleUpdateQuantidade = (id: string, rawValue: string) => {
    const parsed = parseFloat(rawValue.replace(',', '.'));
    const quantidade = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    onUpdateQuantidadeTemp?.(id, quantidade);
  };

  const ingredientes = mode === 'create' ? tempIngredientes : tempIngredientes;

  const total = ingredientes.reduce((sum, ing) => {
    if (!ing.produto) return sum;
    const custoUnitario = ing.produto.unidade_uso 
      ? ing.produto.custo_unitario / (ing.produto.fator_conversao || 1)
      : ing.produto.custo_unitario;
    return sum + (custoUnitario * ing.quantidade);
  }, 0);

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden rounded-xl border-border/70 shadow-none">
        <CardContent className="p-4 sm:p-6 space-y-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setSuggestionLimit(20); }}
                placeholder={localizeText("Buscar ingredientes...")}
                className="pl-9"
              />
            </div>
          </div>

          {matches.length > produtos.length && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{produtos.length} de {matches.length} {localizeText("resultados. Busque pelo nome ou código.")}</span>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setSuggestionLimit(limit => limit + 20)}>Mostrar mais</Button>
            </div>
          )}
          {produtos.length > 0 && (
            <div className="max-h-72 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70 bg-card">
              {produtos.map((produto) => (
                <div
                  key={produto.id}
                  className="flex items-center justify-between gap-3 p-3 sm:px-4 hover:bg-muted/35 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm md:text-base break-words">{produto.nome}</p>
                    <p className="text-xs md:text-sm text-muted-foreground break-words">
                      {formatMoney(produto.custo_unitario, { minimumFractionDigits: 4, maximumFractionDigits: 4 })} / {produto.unidade_uso || produto.unidade_compra}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleAddIngrediente(produto)}
                    className="shrink-0 min-h-11 min-w-11" aria-label={`Adicionar ${produto.nome}`}
                  >
                    <Plus className="h-4 w-4 md:mr-1" />
                    <span className="hidden md:inline">Adicionar</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-xl border-border/70 shadow-none">
        <CardContent className="p-4 sm:p-6">
          {ingredientes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
              Nenhum ingrediente adicionado
            </div>
          ) : (
            <>
              {/* Mobile: cards */}
              <div className="recipe-compact space-y-2">
                {ingredientes.map((ingrediente) => {
                  if (!ingrediente.produto) return null;
                  const unidade = ingrediente.produto.unidade_uso || ingrediente.produto.unidade_compra;
                  const custoUnitario = ingrediente.produto.unidade_uso
                    ? ingrediente.produto.custo_unitario / (ingrediente.produto.fator_conversao || 1)
                    : ingrediente.produto.custo_unitario;
                  const custoTotal = custoUnitario * ingrediente.quantidade;

                  return (
                    <div key={ingrediente.id} className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-sm flex-1">{ingrediente.produto.nome}</p>
                        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Remover ${ingrediente.produto?.nome || 'ingrediente'}`} onClick={() => handleRemoveIngrediente(ingrediente.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-2">
                        <NumericInput
                          className="w-24 text-right"
                          value={ingrediente.quantidade}
                          onChange={(e) => handleUpdateQuantidade(ingrediente.id, e.target.value)}
                        />
                        <span className="text-xs text-muted-foreground">{unidade}</span>
                        <span className="ml-auto text-sm font-semibold">{formatMoney(custoTotal)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">Unit: {formatMoney(custoUnitario, { minimumFractionDigits: 4, maximumFractionDigits: 4 })}</p>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-3 rounded-xl bg-primary/5 px-4 py-3 text-primary">
                  <span className="font-semibold">Total:</span>
                  <span className="font-semibold">{formatMoney(total)}</span>
                </div>
              </div>

              {/* Desktop: tabela */}
              <Table className="recipe-wide-table recipe-component-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>Ingrediente</TableHead>
                    <TableHead className="w-36 text-right">Quantidade</TableHead>
                    <TableHead className="text-right">Unidade</TableHead>
                    <TableHead className="w-36 whitespace-nowrap text-right">Custo Unit.</TableHead>
                    <TableHead className="w-36 whitespace-nowrap text-right">Custo Total</TableHead>
                    <TableHead className="w-14"><span className="sr-only">Ações</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ingredientes.map((ingrediente) => {
                    if (!ingrediente.produto) return null;
                    const unidade = ingrediente.produto.unidade_uso || ingrediente.produto.unidade_compra;
                    const custoUnitario = ingrediente.produto.unidade_uso
                      ? ingrediente.produto.custo_unitario / (ingrediente.produto.fator_conversao || 1)
                      : ingrediente.produto.custo_unitario;
                    const custoTotal = custoUnitario * ingrediente.quantidade;

                    return (
                      <TableRow key={ingrediente.id}>
                        <TableCell>{ingrediente.produto.nome}</TableCell>
                        <TableCell className="text-right">
                          <NumericInput
                            className="ml-auto w-24 text-right tabular-nums"
                            value={ingrediente.quantidade}
                            onChange={(e) => handleUpdateQuantidade(ingrediente.id, e.target.value)}
                          />
                        </TableCell>
                        <TableCell className="text-right">{unidade}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatMoney(custoUnitario, { minimumFractionDigits: 4, maximumFractionDigits: 4 })}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatMoney(custoTotal)}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" aria-label={`Remover ${ingrediente.produto?.nome || 'ingrediente'}`} onClick={() => handleRemoveIngrediente(ingrediente.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow>
                    <TableCell colSpan={4} className="text-right font-semibold">Total:</TableCell>
                    <TableCell className="text-right font-semibold text-primary">{formatMoney(total)}</TableCell>
                    <TableCell></TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
