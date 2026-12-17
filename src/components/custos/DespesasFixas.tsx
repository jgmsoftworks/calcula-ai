import { useCallback } from 'react';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { getBusinessRegion } from '@/lib/business-region';
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Edit, Trash2, Receipt, FolderOpen } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { CategoriasDespesasModal } from './CategoriasDespesasModal';
import { NumericInputPtBr } from '@/components/ui/numeric-input-ptbr';
import { formatters } from '@/lib/formatters';

interface DespesaFixa {
  id: string;
  nome: string;
  descricao?: string;
  valor: number;
  vencimento?: number;
  categoria_id?: string;
  ativo: boolean;
  created_at: string;
}

interface CategoriasDespesas {
  id: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
  created_at: string;
}

export function DespesasFixas() {
  usePortugalTranslation();
  const [despesas, setDespesas] = useState<DespesaFixa[]>([]);
  const [categorias, setCategorias] = useState<CategoriasDespesas[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCategoriaModalOpen, setIsCategoriaModalOpen] = useState(false);
  const [editingDespesa, setEditingDespesa] = useState<DespesaFixa | null>(null);
  const [formData, setFormData] = useState({
    nome: '',
    descricao: '',
    valor: '',
    categoria_id: null as string | null
  });
  const { user } = useAuth();
  const { toast } = useToast();

  const loadDespesas = useCallback(async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('despesas_fixas')
        .select('*')
        .eq('user_id', user.id)
        .order('nome');

      if (error) throw error;
      setDespesas(data || []);
    } catch (error) {
      console.error('Erro ao carregar despesas fixas:', error);
      toast({
        title: "Erro ao carregar despesas",
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  }, [toast, user]);

  const loadCategorias = useCallback(async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('categorias_despesas_fixas')
        .select('*')
        .eq('user_id', user.id)
        .eq('ativo', true)
        .order('nome');

      if (error) throw error;
      setCategorias(data || []);
    } catch (error) {
      console.error('Erro ao carregar categorias:', error);
    }
  }, [user]);

  useEffect(() => {
    loadDespesas();
    loadCategorias();
  }, [loadCategorias, loadDespesas, user]);

  const handleSave = async () => {
    if (!user || !formData.nome || !formData.valor) {
      toast({
        title: "Campos obrigatórios",
        description: "Preencha nome e valor",
        variant: "destructive"
      });
      return;
    }

    try {
      const valorNumerico = parseFloat(formData.valor.replace(/\./g, '').replace(',', '.')) || 0;
      
      const categoriaFinal = formData.categoria_id ?? (selectedCategory && selectedCategory !== 'sem-categoria' ? selectedCategory : null);
      const despesaData = {
        user_id: user.id,
        nome: formData.nome,
        descricao: formData.descricao || null,
        valor: valorNumerico,
        categoria_id: categoriaFinal,
        ativo: true
      };

      console.log('Dados da despesa:', despesaData);
      console.log('Categoria selecionada:', selectedCategory);

      if (editingDespesa) {
        const { error } = await supabase
          .from('despesas_fixas')
          .update(despesaData)
          .eq('id', editingDespesa.id);

        if (error) throw error;

        toast({
          title: "Despesa atualizada",
          description: "Despesa fixa atualizada com sucesso"
        });
      } else {
        const { data, error } = await supabase
          .from('despesas_fixas')
          .insert(despesaData)
          .select();

        if (error) throw error;
        
        console.log('Despesa criada:', data);

        toast({
          title: "Despesa criada",
          description: "Despesa fixa criada com sucesso"
        });
      }

      setIsModalOpen(false);
      setEditingDespesa(null);
      setFormData({ nome: '', descricao: '', valor: '', categoria_id: null });
      loadDespesas();
    } catch (error) {
      console.error('Erro ao salvar despesa:', error);
      toast({
        title: localizeText("Erro ao salvar"),
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  };

  const handleEdit = (despesa: DespesaFixa) => {
    setEditingDespesa(despesa);
    setFormData({
      nome: despesa.nome,
      descricao: despesa.descricao || '',
      valor: formatCurrencyInput(despesa.valor),
      categoria_id: despesa.categoria_id ?? null
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase
        .from('despesas_fixas')
        .delete()
        .eq('id', id);

      if (error) throw error;

      toast({
        title: "Despesa removida",
        description: "Despesa fixa removida com sucesso"
      });

      loadDespesas();
    } catch (error) {
      console.error('Erro ao remover despesa:', error);
      toast({
        title: "Erro ao remover",
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  };

  const handleNewDespesa = () => {
    setEditingDespesa(null);
    setFormData({
      nome: '',
      descricao: '',
      valor: '',
      categoria_id: selectedCategory && selectedCategory !== 'sem-categoria' ? selectedCategory : null
    });
    setIsModalOpen(true);
  };

  const formatCurrencyInput = (value: number) => {
    return new Intl.NumberFormat(getBusinessRegion().locale, {
      style: 'decimal',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value);
  };

  const getTotalDespesas = () => {
    // Soma TODAS as despesas (com e sem categoria)
    return despesas.reduce((total, despesa) => total + despesa.valor, 0);
  };

  const getTotalByCategoria = (categoriaId: string) => {
    return despesas
      .filter(despesa => despesa.categoria_id === categoriaId)
      .reduce((total, despesa) => total + despesa.valor, 0);
  };

  const getTotalSemCategoria = () => {
    return despesas
      .filter(despesa => !despesa.categoria_id)
      .reduce((total, despesa) => total + despesa.valor, 0);
  };

  const filteredDespesas = selectedCategory === 'sem-categoria'
    ? despesas.filter(despesa => !despesa.categoria_id)
    : selectedCategory
    ? despesas.filter(despesa => despesa.categoria_id === selectedCategory)
    : despesas;

  const handleCategoriaCreated = (categoria: CategoriasDespesas) => {
    setCategorias(prev => [...prev, categoria]);
  };

  const handleCategoriaUpdated = () => {
    loadCategorias();
  };

  const filteredTotal = selectedCategory === 'sem-categoria'
    ? getTotalSemCategoria()
    : selectedCategory
    ? getTotalByCategoria(selectedCategory)
    : getTotalDespesas();

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold font-display text-foreground">{localizeText("Despesas Fixas")}</h1>
        <Button onClick={handleNewDespesa} className="h-10 w-full gap-2 rounded-xl sm:w-auto">
          <Plus className="h-4 w-4" aria-hidden="true" />
          Adicionar Despesa
        </Button>
      </div>

      <Card className="overflow-hidden border-border/70">
        <div className="h-1 bg-gradient-brand-horizontal" />
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Total mensal</p>
            <p className="mt-1 text-2xl font-bold font-display tracking-tight tabular-nums text-primary">
              {formatters.valor(getTotalDespesas())}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Receipt className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Despesas cadastradas</p>
              <p className="mt-0.5 text-lg font-semibold font-display tabular-nums text-foreground">{despesas.length}</p>
            </div>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden border-border/70">
        <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-end sm:justify-between sm:px-5 sm:py-4">
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <div className="min-w-[min(100%,200px)] flex-1 space-y-1.5 sm:w-64 sm:flex-none">
              <Label htmlFor="filtro-categoria-despesa" className="text-xs font-medium">Categoria</Label>
              <Select value={selectedCategory ?? 'all'} onValueChange={(value) => setSelectedCategory(value === 'all' ? null : value)}>
                <SelectTrigger id="filtro-categoria-despesa" className="h-10">
                  <SelectValue placeholder="Todas as categorias" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as categorias</SelectItem>
                  {categorias.map((categoria) => (
                    <SelectItem key={categoria.id} value={categoria.id}>
                      {categoria.nome} · {formatters.valor(getTotalByCategoria(categoria.id))}
                    </SelectItem>
                  ))}
                  {despesas.some(despesa => !despesa.categoria_id) && (
                    <SelectItem value="sem-categoria">Sem categoria · {formatters.valor(getTotalSemCategoria())}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={() => setIsCategoriaModalOpen(true)} className="h-10 gap-2 rounded-xl">
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
              Categorias
            </Button>
          </div>
          {selectedCategory && (
            <div className="flex items-center justify-between gap-x-4 text-sm sm:flex-col sm:items-end sm:gap-0">
              <p className="text-xs text-muted-foreground">Total da categoria</p>
              <p className="font-semibold font-display tabular-nums text-primary">{formatters.valor(filteredTotal)}</p>
            </div>
          )}
        </div>

        {filteredDespesas.length === 0 ? (
          <CardContent className="px-5 py-12 text-center">
            <Receipt className="mx-auto mb-3 h-10 w-10 text-muted-foreground opacity-40" aria-hidden="true" />
            <p className="text-sm font-medium font-display">{localizeText("Nenhuma despesa cadastrada")}</p>
            <p className="mt-1 text-xs text-muted-foreground">Clique em "Adicionar Despesa" para começar.</p>
          </CardContent>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,160px)_128px_80px] items-center gap-3 border-b border-border bg-muted/50 px-5 py-3 text-xs font-medium text-muted-foreground lg:grid">
              <span>Despesa</span>
              <span>Categoria</span>
              <span className="text-right">Valor mensal</span>
              <span className="text-right">Ações</span>
            </div>
            <ul aria-label="Despesas fixas" className="divide-y divide-border/60">
              {filteredDespesas.map((despesa) => {
                const categoria = categorias.find(c => c.id === despesa.categoria_id);
                return (
                  <li key={despesa.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-4 transition-colors hover:bg-muted/30 lg:grid-cols-[minmax(0,1fr)_minmax(0,160px)_128px_80px] lg:gap-y-0 lg:px-5 lg:py-3">
                    <div className="col-start-1 row-start-1 min-w-0">
                      <p className="break-words text-sm font-semibold font-display leading-tight text-foreground">{despesa.nome}</p>
                      {despesa.descricao && (
                        <p title={despesa.descricao} className="mt-1 line-clamp-2 whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground">{despesa.descricao}</p>
                      )}
                    </div>
                    <div className="col-start-1 row-start-2 min-w-0 lg:col-start-2 lg:row-start-1">
                      {categoria ? (
                        <span className="inline-flex max-w-full rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                          <span className="truncate" title={categoria.nome}>{categoria.nome}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sem categoria</span>
                      )}
                    </div>
                    <div className="col-start-2 row-start-2 text-right lg:col-start-3 lg:row-start-1">
                      <p className="text-xs text-muted-foreground lg:hidden">Valor mensal</p>
                      <p className="whitespace-nowrap text-sm font-bold font-display tabular-nums text-foreground">{formatters.valor(despesa.valor)}</p>
                    </div>
                    <div className="col-start-2 row-start-1 flex justify-end gap-1 lg:col-start-4">
                      <Button size="sm" variant="ghost" onClick={() => handleEdit(despesa)} className="h-9 w-9 rounded-lg p-0 text-muted-foreground hover:text-primary lg:h-8 lg:w-8" aria-label={`Editar ${despesa.nome}`} title="Editar">
                        <Edit className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => handleDelete(despesa.id)} className="h-9 w-9 rounded-lg p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive lg:h-8 lg:w-8" aria-label={`Excluir ${despesa.nome}`} title="Excluir">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-[460px] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-h-[90dvh] sm:p-0">
          <DialogHeader className="shrink-0 border-b border-border/80 px-5 py-4 pr-12 text-left sm:px-6 sm:pr-14">
            <DialogTitle className="flex items-center gap-3 font-display text-lg">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Receipt className="h-4 w-4" aria-hidden="true" />
              </span>
              {editingDespesa ? 'Editar Despesa' : 'Adicionar Despesa'}
            </DialogTitle>
            <DialogDescription className="sr-only">Preencha os dados da despesa fixa.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
            <div className="space-y-1.5">
              <Label htmlFor="nome" className="text-sm">Nome da despesa</Label>
              <Input
                id="nome"
                value={formData.nome}
                onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                placeholder="Ex: Aluguel, Energia, Internet..."
              />
            </div>
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="valor" className="text-sm">Valor mensal</Label>
                <NumericInputPtBr
                  id="valor"
                  tipo="valor"
                  value={parseFloat(formData.valor.replace(/\./g, '').replace(',', '.')) || 0}
                  onChange={(valor) => setFormData({ ...formData, valor: formatCurrencyInput(valor) })}
                  min={0}
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="categoria-despesa" className="text-sm">Categoria <span className="font-normal text-xs text-muted-foreground">(opcional)</span></Label>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setIsCategoriaModalOpen(true)} className="h-7 shrink-0 gap-1 px-2 text-xs text-primary">
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    Nova categoria
                  </Button>
                </div>
                <Select
                  value={formData.categoria_id ?? 'none'}
                  onValueChange={(v) => setFormData({ ...formData, categoria_id: v === 'none' ? null : v })}
                >
                  <SelectTrigger id="categoria-despesa">
                    <SelectValue placeholder="Sem categoria" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem categoria</SelectItem>
                    {categorias.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>{cat.nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="descricao" className="text-sm">Descrição <span className="font-normal text-xs text-muted-foreground">(opcional)</span></Label>
              <Textarea
                id="descricao"
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Descrição adicional..."
                className="min-h-[72px] resize-y"
              />
            </div>
          </div>
          <div className="flex shrink-0 gap-2 border-t border-border/80 bg-muted/20 px-5 py-3 sm:justify-end sm:px-6">
            <Button variant="outline" onClick={() => setIsModalOpen(false)} className="flex-1 rounded-xl sm:flex-none sm:px-6">
              Cancelar
            </Button>
            <Button onClick={handleSave} className="flex-1 rounded-xl sm:flex-none sm:px-8">
              {editingDespesa ? 'Atualizar' : 'Salvar'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <CategoriasDespesasModal
        isOpen={isCategoriaModalOpen}
        onClose={() => setIsCategoriaModalOpen(false)}
        onCategoriaCreated={handleCategoriaCreated}
        onCategoriaUpdated={handleCategoriaUpdated}
        categorias={categorias}
      />
    </div>
  );
}
