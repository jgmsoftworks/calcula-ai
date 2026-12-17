import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Plus, Edit, Trash2, X, Check, FolderOpen, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';

interface CategoriasDespesas {
  id: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
  created_at: string;
}

interface CategoriasDespesasModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCategoriaCreated: (categoria: CategoriasDespesas) => void;
  categorias: CategoriasDespesas[];
  onCategoriaUpdated: () => void;
}

export function CategoriasDespesasModal({ 
  isOpen, 
  onClose, 
  onCategoriaCreated, 
  categorias, 
  onCategoriaUpdated 
}: CategoriasDespesasModalProps) {
  usePortugalTranslation();
  const [novaCategoria, setNovaCategoria] = useState('');
  const [descricaoCategoria, setDescricaoCategoria] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNome, setEditingNome] = useState('');
  const [editingDescricao, setEditingDescricao] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const { user } = useAuth();
  const { toast } = useToast();

  const filteredCategorias = categorias.filter(categoria =>
    categoria.nome.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !novaCategoria.trim()) return;

    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('categorias_despesas_fixas')
        .insert({
          user_id: user.id,
          nome: novaCategoria.trim(),
          descricao: descricaoCategoria.trim() || null,
          ativo: true
        })
        .select()
        .single();

      if (error) throw error;

      onCategoriaCreated(data);
      setNovaCategoria('');
      setDescricaoCategoria('');
      toast({
        title: "Categoria criada",
        description: "Nova categoria de despesa fixa criada com sucesso"
      });
    } catch (error) {
      console.error('Erro ao criar categoria:', error);
      toast({
        title: "Erro ao criar categoria",
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleEdit = (categoria: CategoriasDespesas) => {
    setEditingId(categoria.id);
    setEditingNome(categoria.nome);
    setEditingDescricao(categoria.descricao || '');
  };

  const handleSaveEdit = async () => {
    if (!editingNome.trim() || !editingId) return;

    try {
      const { error } = await supabase
        .from('categorias_despesas_fixas')
        .update({ 
          nome: editingNome.trim(),
          descricao: editingDescricao.trim() || null
        })
        .eq('id', editingId);

      if (error) throw error;

      setEditingId(null);
      setEditingNome('');
      setEditingDescricao('');
      onCategoriaUpdated();
      onCategoriaUpdated();
      toast({
        title: "Categoria atualizada",
        description: "Nome da categoria atualizado com sucesso"
      });
    } catch (error) {
      console.error('Erro ao atualizar categoria:', error);
      toast({
        title: "Erro ao atualizar",
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingNome('');
    setEditingDescricao('');
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase
        .from('categorias_despesas_fixas')
        .update({ ativo: false })
        .eq('id', id);

      if (error) throw error;

      onCategoriaUpdated();
      toast({
        title: "Categoria removida",
        description: "Categoria removida com sucesso"
      });
    } catch (error) {
      console.error('Erro ao remover categoria:', error);
      toast({
        title: "Erro ao remover",
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-[740px] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-h-[90dvh] sm:p-0">
        <DialogHeader className="shrink-0 border-b border-border/80 px-5 py-4 pr-14 text-left sm:px-6 sm:pr-16">
          <DialogTitle className="flex items-center gap-3 font-display text-lg">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            Gerenciar Categorias
          </DialogTitle>
          <DialogDescription className="sr-only">Adicione, busque ou edite categorias de despesas fixas.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="grid min-w-0 divide-y divide-border/70 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] md:divide-x md:divide-y-0">
            <form onSubmit={handleSubmit} className="min-w-0 space-y-4 bg-muted/20 px-5 py-5 sm:px-6">
              <h3 className="font-display text-sm font-semibold">Nova categoria</h3>
              <div className="space-y-1.5">
                <Label htmlFor="despesa-categoria-nome" className="text-sm">Nome da categoria</Label>
                <Input
                  id="despesa-categoria-nome"
                  value={novaCategoria}
                  onChange={(e) => setNovaCategoria(e.target.value)}
                  placeholder="Ex: Administrativas, Transporte..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="despesa-categoria-descricao" className="text-sm">
                  Descrição <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <Textarea
                  id="despesa-categoria-descricao"
                  value={descricaoCategoria}
                  onChange={(e) => setDescricaoCategoria(e.target.value)}
                  placeholder="Descreva a categoria..."
                  className="min-h-[80px] resize-y"
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={isLoading || !novaCategoria.trim()} className="gap-2 rounded-xl">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Adicionar Categoria
                </Button>
              </div>
            </form>

            <section aria-labelledby="despesas-categorias-title" className="min-w-0 space-y-3 px-5 py-5 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <h3 id="despesas-categorias-title" className="font-display text-sm font-semibold">Categorias cadastradas</h3>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{categorias.length}</span>
              </div>
              <div className="relative">
                <Label htmlFor="despesa-categoria-busca" className="sr-only">{localizeText("Buscar categoria")}</Label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="despesa-categoria-busca"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={localizeText("Buscar categoria")}
                  className="pl-9 pr-9"
                />
                {searchTerm && (
                  <Button type="button" variant="ghost" size="sm" className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 rounded-lg p-0" aria-label="Limpar busca" onClick={() => setSearchTerm('')}>
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {filteredCategorias.length === 0 ? (
                <div role="status" className="rounded-xl border border-dashed border-border px-3 py-7 text-center text-sm text-muted-foreground">
                  {categorias.length === 0 ? 'Nenhuma categoria cadastrada' : 'Nenhuma categoria encontrada'}
                </div>
              ) : (
                <ul role="list" aria-label="Categorias cadastradas" className="divide-y divide-border/70 rounded-xl border border-border/70 md:max-h-[340px] md:overflow-y-auto">
                  {filteredCategorias.map((categoria) => (
                    <li key={categoria.id} className="min-w-0">
                      {editingId === categoria.id ? (
                        <div className="space-y-3 bg-muted/25 p-3">
                          <div className="space-y-1.5">
                            <Label htmlFor="despesa-categoria-editar-nome" className="text-xs">Nome da categoria</Label>
                            <Input
                              id="despesa-categoria-editar-nome"
                              value={editingNome}
                              onChange={(e) => setEditingNome(e.target.value)}
                              placeholder="Nome da categoria"
                              autoFocus
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="despesa-categoria-editar-descricao" className="text-xs">Descrição (opcional)</Label>
                            <Textarea
                              id="despesa-categoria-editar-descricao"
                              value={editingDescricao}
                              onChange={(e) => setEditingDescricao(e.target.value)}
                              placeholder="Descrição (opcional)"
                              className="min-h-[72px] resize-y"
                            />
                          </div>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button type="button" size="sm" variant="outline" onClick={handleCancelEdit} className="rounded-lg">
                              Cancelar
                            </Button>
                            <Button type="button" size="sm" disabled={!editingNome.trim()} onClick={handleSaveEdit} className="gap-1.5 rounded-lg">
                              <Check className="h-4 w-4" aria-hidden="true" />
                              Salvar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex min-w-0 items-center gap-3 px-3 py-3">
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium leading-snug">{categoria.nome}</p>
                            {categoria.descricao && (
                              <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">{categoria.descricao}</p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button type="button" size="sm" variant="ghost" onClick={() => handleEdit(categoria)} className="h-9 w-9 rounded-lg p-0 text-muted-foreground hover:text-primary" aria-label={`Editar ${categoria.nome}`} title="Editar">
                              <Edit className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => handleDelete(categoria.id)} className="h-9 w-9 rounded-lg p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Apagar ${categoria.nome}`} title="Apagar">
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
