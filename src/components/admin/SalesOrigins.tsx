import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

type Sale = {
  created: number;
  amount: number;
  email: string | null;
  subscriptionId: string;
  adId: string | null;
};
type Report = { sales: Sale[]; truncated: boolean };

// The creative is a label only. Keep the original ID visible, even for future ads.
const titles: Record<string, string> = {
  '120249476737550539': 'Sua pizzaria vende. Quanto fica no caixa?',
  '120249476737560539': 'Quanto sobra na pizza de R$ 29,90?',
};

function origin(id: string | null) {
  return id ? titles[id] || 'Anúncio da Meta' : 'Sem atribuição';
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dateTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
});
const day = 86_400_000;
function initialPeriod() {
  const today = Date.now() - 3 * 3_600_000;
  return {
    from: new Date(today - 29 * day).toISOString().slice(0, 10),
    to: new Date(today).toISOString().slice(0, 10),
  };
}
const input = 'block h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm';

export function SalesOrigins() {
  const [dates, setDates] = useState(initialPeriod);
  const [period, setPeriod] = useState(dates);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState(false);
  const changed = period.from !== dates.from || period.to !== dates.to;
  const span = Date.parse(dates.to) - Date.parse(dates.from);
  const valid = span >= 0 && span < 31 * day;
  const loading = !report && !error;

  useEffect(() => {
    let active = true;
    async function load() {
      if (!active) return;
      try {
        const { data, error: failure } = await supabase.functions.invoke<Report>('stripe-admin-dashboard', {
          body: { action: 'sales_origin', ...period },
        });
        if (failure || !data || !Array.isArray(data.sales)) throw new Error('report_unavailable');
        if (active) setReport(data);
      } catch {
        if (active) setError(true);
      }
    }
    void Promise.resolve().then(load);
    return () => { active = false; };
  }, [period]);

  return (
    <section className="space-y-5 rounded-xl border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Origem das vendas</h2>
          <p className="text-sm text-muted-foreground">Data de abertura do checkout em Brasília · até 31 dias</p>
        </div>
        <form className="grid w-full grid-cols-2 items-end gap-2 sm:w-auto sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={event => {
            event.preventDefault();
            if (!valid || loading) return;
            setReport(null);
            setError(false);
            setPeriod({ ...dates });
          }}>
          <label className="min-w-0 text-sm">De
            <input className={input} type="date" required value={dates.from}
              onChange={event => setDates({ ...dates, from: event.target.value })} />
          </label>
          <label className="min-w-0 text-sm">Até
            <input className={input} type="date" required value={dates.to}
              onChange={event => setDates({ ...dates, to: event.target.value })} />
          </label>
          <button type="submit" disabled={loading || !valid}
            className="col-span-2 h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 sm:col-span-1">
            {changed ? 'Aplicar período' : 'Atualizar'}
          </button>
        </form>
      </div>
      {!valid ? <p role="alert">Escolha um período válido de até 31 dias.</p>
        : changed ? <p role="status">Aplique o período para consultar as vendas.</p>
        : error ? <p role="alert" className="text-destructive">A consulta à Stripe falhou. Clique em Atualizar para tentar de novo.</p>
        : report ? <SalesList report={report} />
        : <p role="status">Consultando as vendas na Stripe…</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Pagamentos iniciais em reais na conta atual, sem renovações e antes de estornos.
        A origem vem do ID no link do anúncio. Sem esse ID ou sem permissão de marketing, a venda fica sem atribuição.
      </p>
    </section>
  );
}

function SalesList({ report }: { report: Report }) {
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [search, setSearch] = useState('');
  const groups = new Map<string | null, { count: number; amount: number }>();
  let gross = 0;
  for (const sale of report.sales) {
    const group = groups.get(sale.adId) ?? { count: 0, amount: 0 };
    group.count++;
    group.amount += sale.amount;
    gross += sale.amount;
    groups.set(sale.adId, group);
  }
  const missing = groups.get(null)?.count ?? 0;
  const query = search.trim().toLowerCase();
  const visible = report.sales.filter(sale =>
    (selected === undefined || sale.adId === selected) &&
    [sale.email, sale.subscriptionId, sale.adId, origin(sale.adId)].some(s => s?.toLowerCase().includes(query)));

  return (
    <>
      {report.truncated && <p className="rounded-lg border p-3 text-sm" role="alert">
        Resultado parcial. A consulta atingiu 1.000 checkouts. Reduza o período para conferir os totais.
      </p>}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Vendas pagas', report.sales.length], ['Valor bruto', currency.format(gross / 100)],
          ['Com anúncio', report.sales.length - missing], ['Sem atribuição', missing],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-muted/50 p-3 sm:p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-lg font-semibold tabular-nums sm:text-xl">{value}</dd>
          </div>
        ))}
      </dl>
      {!report.sales.length ? <p className="py-6 text-center text-sm">Nenhuma venda paga neste período.</p> : (
        <>
          <div className="grid gap-2 md:grid-cols-2">
            {Array.from(groups, ([id, group]) => (
              <button type="button" key={id ?? 'unknown'} aria-pressed={selected === id}
                onClick={() => setSelected(selected === id ? undefined : id)}
                className="min-w-0 rounded-xl border p-4 text-left text-sm transition-colors hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-primary/5">
                <span className="block font-semibold">{origin(id)}</span>
                <span className="block break-all text-xs text-muted-foreground">{id ? 'ID ' + id : 'Origem não informada'}</span>
                <span className="mt-3 flex flex-wrap justify-between gap-2">
                  <span>{group.count} {group.count === 1 ? 'venda' : 'vendas'}</span>
                  <strong className="text-primary">{currency.format(group.amount / 100)}</strong>
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input type="search" aria-label="Buscar vendas" placeholder="E-mail, assinatura ou anúncio"
              className={input + ' sm:max-w-xs'} value={search} onChange={event => setSearch(event.target.value)} />
            <button type="button" className="text-sm font-medium text-primary hover:underline"
              onClick={() => { setSearch(''); setSelected(undefined); }}>Ver todas ({report.sales.length})</button>
          </div>
          <ul className="divide-y border-t text-sm" aria-label="Vendas por anúncio">
            {visible.map(sale => (
              <li key={sale.subscriptionId} className="grid items-center gap-2 py-4 md:grid-cols-[1fr_1fr_auto] md:gap-5">
                <div className="min-w-0 break-all">
                  <p className="font-medium">{sale.email || 'E-mail indisponível'}</p>
                  <p className="text-xs text-muted-foreground">{sale.subscriptionId}</p>
                </div>
                <div className="min-w-0">
                  <p>{origin(sale.adId)}</p>
                  {sale.adId && <p className="break-all text-xs text-muted-foreground">ID {sale.adId}</p>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 md:block md:text-right">
                  <strong>{currency.format(sale.amount / 100)}</strong>
                  <p className="text-xs text-muted-foreground">{dateTime.format(sale.created * 1000)}</p>
                </div>
              </li>
            ))}
          </ul>
          {!visible.length && <p role="status">Nenhuma venda corresponde à busca.</p>}
        </>
      )}
    </>
  );
}
