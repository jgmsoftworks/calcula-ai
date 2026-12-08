import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { getBusinessRegion } from '@/lib/business-region';
import { useMemo, useState } from 'react';
import { addMonths, endOfMonth, format, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, Package, ChefHat, AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import { usePerdas, type Perda } from '@/hooks/usePerdas';
import { usePerdasConsulta } from '@/hooks/usePerdasConsulta';
import { RegistrarPerdaModal } from '@/components/estoque/perdas/RegistrarPerdaModal';
import { formatBRL } from '@/lib/formatters';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export default function Perdas() {
  usePortugalTranslation();
  const { locale, timeZone } = getBusinessRegion();
  const mesAtual = formatInTimeZone(new Date(), timeZone, 'yyyy-MM-01');
  const [mesSelecionado, setMesSelecionado] = useState<string | null>(null);
  const mes = mesSelecionado ?? mesAtual;
  const filtros = useMemo(() => ({
    dataInicio: mes,
    dataFim: format(endOfMonth(parseISO(mes)), 'yyyy-MM-dd'),
  }), [mes]);
  const mesLabel = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(parseISO(mes));
  const { excluirPerda } = usePerdas();
  const { perdas, loading, error, reload: load } = usePerdasConsulta(filtros);
  const [modalOpen, setModalOpen] = useState(false);
  const [perdaParaExcluir, setPerdaParaExcluir] = useState<Perda | null>(null);

  const totalPerda = perdas.reduce((s, p) => s + Number(p.custo_total || 0), 0);
  const totalProdutos = perdas.filter(p => p.tipo === 'produto').length;
  const totalReceitas = perdas.filter(p => p.tipo === 'receita').length;
  const totaisDisponiveis = !loading && !error;

  const mudarMes = (passo: number) => {
    setMesSelecionado(anterior => {
      const proximo = format(addMonths(parseISO(anterior ?? mesAtual), passo), 'yyyy-MM-01');
      return proximo >= mesAtual ? null : proximo;
    });
  };

  const handleSaved = () => {
    setMesSelecionado(null);
    load();
  };

  const handleConfirmDelete = async () => {
    if (!perdaParaExcluir) return;
    const ok = await excluirPerda(perdaParaExcluir.id);
    setPerdaParaExcluir(null);
    if (ok) load();
  };

  return (
    <div className="space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Histórico de perdas</h3>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div role="group" aria-label="Período das perdas" className="flex flex-1 items-center justify-between rounded-lg border bg-card sm:flex-none">
            <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div aria-live="polite" className="min-w-36 overflow-hidden px-2 text-center text-sm font-medium">
              <span key={mes} className="block first-letter:uppercase motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200">
                {mesLabel}
              </span>
            </div>
            <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label="Próximo mês" disabled={mes >= mesAtual} onClick={() => mudarMes(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <Button onClick={() => setModalOpen(true)} className="flex-1 gap-2 whitespace-nowrap sm:flex-none">
            <Plus className="h-4 w-4" /> Registrar perda
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4 glass-card">
          <p className="text-xs text-muted-foreground">Total perdido</p>
          <p className="text-2xl font-bold text-destructive">{totaisDisponiveis ? formatBRL(totalPerda) : '—'}</p>
        </Card>
        <Card className="p-4 glass-card">
          <p className="text-xs text-muted-foreground">Perdas de produtos</p>
          <p className="text-2xl font-bold">{totaisDisponiveis ? totalProdutos : '—'}</p>
        </Card>
        <Card className="p-4 glass-card">
          <p className="text-xs text-muted-foreground">Perdas de receitas</p>
          <p className="text-2xl font-bold">{totaisDisponiveis ? totalReceitas : '—'}</p>
        </Card>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-muted-foreground">{localizeText("Carregando...")}</Card>
      ) : error ? (
        <Card className="p-6 space-y-3">
          <p role="alert">Não foi possível carregar as perdas.</p>
          <Button variant="outline" onClick={load}>Tentar novamente</Button>
        </Card>
      ) : perdas.length === 0 ? (
        <Card className="p-10 text-center glass-card">
          <AlertTriangle className="h-10 w-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-muted-foreground">Nenhuma perda registrada neste mês.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {perdas.map(p => (
            <Card key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 p-3 transition-shadow hover:shadow-md sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-center sm:p-4">
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0 ${p.tipo === 'produto' ? 'bg-blue-500/10 text-blue-600' : 'bg-orange-500/10 text-orange-600'}`}>
                {p.tipo === 'produto' ? <Package className="h-5 w-5" /> : <ChefHat className="h-5 w-5" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold truncate">{p.nome_item}</p>
                  <Badge variant="outline" className="text-[10px]">{p.origem_estoque === 'geladeira' ? 'Geladeira' : p.tipo === 'produto' ? 'Produto' : 'Receita'}</Badge>
                </div>
                <p className="break-words text-xs leading-relaxed text-muted-foreground">
                  {new Date(p.data_perda).toLocaleString(locale, { timeZone })} · Qtd: {p.quantidade} {p.unidade || ''} · {p.motivo}
                  {p.motivo === 'Outro' && p.motivo_outro ? ` (${p.motivo_outro})` : ''}
                  {p.responsavel ? ` · ${p.responsavel}` : ''}
                </p>
                {p.observacao && <p className="text-xs text-muted-foreground italic mt-0.5 truncate">{p.observacao}</p>}
              </div>
              <div className="col-start-2 row-start-2 text-left sm:col-auto sm:row-auto sm:text-right">
                <p className="text-xs text-muted-foreground">Custo</p>
                <p className="font-bold text-destructive">{formatBRL(Number(p.custo_total))}</p>
              </div>
              <Button variant="ghost" size="icon" className="col-start-3 row-start-1 h-10 w-10 text-muted-foreground hover:text-destructive sm:col-auto sm:row-auto sm:h-8 sm:w-8" onClick={() => setPerdaParaExcluir(p)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </Card>
          ))}
        </div>
      )}

      <RegistrarPerdaModal open={modalOpen} onOpenChange={setModalOpen} onSaved={handleSaved} />

      <AlertDialog open={!!perdaParaExcluir} onOpenChange={(o) => !o && setPerdaParaExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{localizeText("Excluir perda?")}</AlertDialogTitle>
            <AlertDialogDescription>{localizeText("Esta ação remove o registro da perda. A movimentação de estoque já realizada NÃO será revertida.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete} className="bg-destructive hover:bg-destructive/90">{localizeText("Excluir")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
