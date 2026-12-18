import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight, BarChart3, Calculator, CalendarDays, Check, ChevronDown,
  ClipboardList, Coins, Package, Percent,
} from 'lucide-react';
import logo from '@/assets/logo-calculaai-auth.webp';
import desktopMascotVideo from '@/assets/hero-calculaai-desktop-loop.mp4';
import mobileMascotVideo from '@/assets/hero-calculaai-mobile-loop.mp4';
import desktopMascotPoster from '@/assets/hero-calculaai-desktop-poster.webp';
import mobileMascotPoster from '@/assets/hero-calculaai-mobile-poster.webp';
import { ManageCookiesButton } from '@/components/legal/CookieBanner';
import { planBenefits, planPositioning } from '@/components/planos/plan-presentation';
import { useBusinessRegion } from '@/contexts/BusinessRegionContext';
import { formatPreco, planPriceAvailable, precoDoPlano, usePlanos } from '@/hooks/usePlanos';
import type { Billing, PlanSlug } from '@/hooks/usePlanos';
import { useVisibleLoopVideo } from '@/hooks/useVisibleLoopVideo';
import './PublicHome.css';

const mobileMascots = { src: mobileMascotVideo, media: '(max-width: 800px)' };

const challenges = [
  ['Preço no achismo', 'Conheça seus custos antes de definir o preço de cada produto.'],
  ['Custos esquecidos', 'Inclua embalagem, mão de obra, gás, energia e taxas na conta.'],
  ['Mais vendas, menos resultado', 'Acompanhe quanto sobra de cada venda para decidir o que vale produzir.'],
];

const features = [
  [ClipboardList, 'Fichas técnicas', 'Padronize ingredientes, preparo e rendimento. Confira o custo de cada receita.'],
  [Coins, 'Custos da operação', 'Reúna despesas fixas, folha de pagamento e encargos de venda.'],
  [Package, 'Estoque', 'Acompanhe entradas, saídas, perdas e o histórico de movimentações.'],
  [Calculator, 'Precificação', 'Calcule o preço por produto e compare o resultado em cada canal de venda.'],
  [Percent, 'Markup', 'Considere despesas, taxas e margem desejada ao formar o preço.'],
  [BarChart3, 'Produtividade', 'Acompanhe o desempenho da produção e o que sai da cozinha.'],
  [CalendarDays, 'Rotina da cozinha', 'Organize o cronograma e acompanhe as tarefas da equipe.'],
] as const;

const segments = [
  'Docerias', 'Restaurantes', 'Hamburguerias', 'Pizzarias', 'Bares', 'Food trucks', 'Cozinhas industriais',
];

const gettingStarted = [
  ['Escolha seu plano', 'Compare os recursos e pague pela Stripe.'],
  ['Acesse sua conta', 'Confira o e-mail da compra. No primeiro acesso, troque a senha temporária pela sua.'],
  ['Calcule sua primeira receita', 'Cadastre os ingredientes e confira o custo e o preço de venda.'],
];

const questions = [
  ['Como começo a usar?', 'Escolha o plano e pague pela Stripe. Após a confirmação, enviamos as instruções para o e-mail usado na compra. Se já tiver conta, use sua senha atual.'],
  ['Serve para o meu tipo de negócio?', 'A Calcula Aí atende negócios de alimentação que precisam organizar receitas, custos e estoque, como docerias, restaurantes, bares e operações de delivery.'],
  ['Preciso entender de finanças?', 'Você começa registrando ingredientes, receitas e despesas da sua operação. A plataforma organiza esses dados para ajudar na formação dos preços.'],
  ['Como funciona a precificação?', 'O sistema usa o custo da ficha técnica e as despesas e taxas do markup. A precisão do resultado depende dos dados que você cadastrar.'],
  ['Consigo usar pelo celular?', 'Sim. Acesse pelo navegador do celular, tablet ou computador com conexão à internet.'],
  ['Quais planos incluem suporte?', 'O suporte da plataforma está disponível no Profissional e no Empresarial. O Iniciante não inclui esse atendimento.'],
  ['Qual é a diferença entre mensal e anual?', 'Os limites são do plano escolhido. A opção mensal é cobrada por mês e a anual é cobrada pelo total de 12 meses.'],
  ['Como funciona o cancelamento?', 'Você gerencia sua assinatura no sistema. As condições de cancelamento e renovação estão nos Termos de Uso.'],
];

const guides = [
  ['precificacao-de-alimentos', 'Precificação de alimentos', 'Parta do custo por porção. Inclua embalagem, despesas e taxas do canal de venda para saber quanto sobra no preço que você pratica.'],
  ['ficha-tecnica-de-alimentos', 'Ficha técnica de alimentos', 'Registre os ingredientes, as quantidades e o rendimento do preparo. Com a ficha, você consegue repetir a receita e acompanhar o custo por porção.'],
  ['cmv-restaurante', 'CMV de restaurante', 'O custo da mercadoria vendida indica quanto do faturamento foi usado nas mercadorias. Acompanhe o indicador por período para entender o impacto do estoque no resultado.'],
];

const PAYMENT_LINKS: Record<PlanSlug, Record<Billing, string>> = {
  lite: {
    monthly: "https://buy.stripe.com/00wbJ051ydakb4X1m17IY00",
    yearly: "https://buy.stripe.com/8x25kCalSeeo3Cv8Ot7IY09",
  },
  professional: {
    monthly: "https://buy.stripe.com/3cI6oGdy4b2c7SL0hX7IY0a",
    yearly: "https://buy.stripe.com/9B63cudy4gmwb4X8Ot7IY0b",
  },
  enterprise: {
    monthly: "https://buy.stripe.com/fZu28qalS5HS6OHd4J7IY0c",
    yearly: "https://buy.stripe.com/fZu14m65Cgmwb4XggV7IY0d",
  },
};

function paymentUrl(search: string, plan: PlanSlug, billing: Billing) {
  const url = new URL(PAYMENT_LINKS[plan][billing]);
  const params = new URLSearchParams(search);
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const value = params.get(key);
    if (value) url.searchParams.set(key, value.slice(0, 200));
  }
  return url.toString();
}

function HomeMascots() {
  const { hostRef, videoRef } = useVisibleLoopVideo(desktopMascotVideo, mobileMascots);

  return (
    <div className="site-hero-mascots" ref={hostRef}>
      <picture>
        <source media={mobileMascots.media} srcSet={mobileMascotPoster} width={1080} height={500} />
        <img
          alt="Mascotes da Calcula Aí trabalhando na cozinha"
          src={desktopMascotPoster}
          width={1280}
          height={720}
          decoding="async"
        />
      </picture>
      <video
        ref={videoRef}
        muted
        loop
        playsInline
        preload="none"
        disablePictureInPicture
        disableRemotePlayback
        tabIndex={-1}
        aria-hidden="true"
      />
    </div>
  );
}

function PublicPlans({ search }: { search: string }) {
  const [billing, setBilling] = useState<Billing>('monthly');
  const { country } = useBusinessRegion();
  const { planos, loading, error, reload } = usePlanos();
  const hasAnnualAnalysis = country === 'BR';

  return (
    <section id="planos" className="site-section site-soft" aria-labelledby="site-plans-title">
      <div className="site-wrap">
        <h2 id="site-plans-title">O plano certo para o seu momento.</h2>
        <p className="site-intro">Compare os recursos e escolha a cobrança mensal ou anual.</p>
        {loading ? <p role="status">Carregando planos…</p> : error || !planos.length ? (
          <div className="site-plan-fallback">
            <p>Consulte os planos também dentro da Calcula Aí.</p>
            <button type="button" className="site-button site-button-outline" onClick={reload}>Recarregar planos</button>
          </div>
        ) : (
          <>
            <div className="site-billing" role="group" aria-label="Período da assinatura">
              <button type="button" aria-pressed={billing === 'monthly'} onClick={() => setBilling('monthly')}>Mensal</button>
              <button type="button" aria-pressed={billing === 'yearly'} onClick={() => setBilling('yearly')}>Anual</button>
            </div>
            <div className="site-grid" aria-live="polite">
              {planos.map((plan) => {
                const price = precoDoPlano(plan, billing);
                const available = price > 0 && planPriceAvailable(plan, billing);
                return (
                  <article className={`site-card site-plan${plan.slug === 'professional' ? ' site-plan-featured' : ''}`} key={plan.id}>
                    <h3>{plan.nome_publico}</h3>
                    <p>{planPositioning[plan.slug]?.description ?? plan.descricao}</p>
                    <p className="site-price">
                      {available ? <><strong>{formatPreco(price, plan.moeda)}</strong> /{billing === 'yearly' ? 'ano' : 'mês'}</> : 'Consulte a disponibilidade no app'}
                    </p>
                    {available && billing === 'yearly' && (
                      <p className="site-plan-note">Equivale a {formatPreco(Math.round(price / 12), plan.moeda)} por mês, com cobrança anual.</p>
                    )}
                    <ul className="site-benefits">
                      {planBenefits(plan).map(({ label, included }) => (
                        <li key={label}>{included && <Check size={16} aria-hidden="true" />}<span>{label}</span></li>
                      ))}
                    </ul>
                    {available && billing === 'yearly' && hasAnnualAnalysis && (
                      <p className="site-plan-note">Inclui 1 Análise do Negócio durante a vigência anual.</p>
                    )}
                    {available && country === 'BR' && plan.moeda.toUpperCase() === 'BRL' && PAYMENT_LINKS[plan.slug] ? (
                      <a className="site-button site-button-outline" href={paymentUrl(search, plan.slug, billing)}>
                        Assinar {plan.nome_publico} <ArrowRight size={16} aria-hidden="true" />
                      </a>
                    ) : <Link className="site-button site-button-outline" to="/auth">Entrar</Link>}
                  </article>
                );
              })}
            </div>
            <p className="site-plan-note">Renovação automática. O acesso será enviado ao e-mail usado no pagamento.</p>
          </>
        )}
      </div>
    </section>
  );
}

export default function PublicHome() {
  const { search, hash } = useLocation();
  const { country } = useBusinessRegion();

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div className="public-home" id="inicio" lang="pt-BR">
      <a className="site-skip" href="#conteudo">Pular para o conteúdo</a>
      <header className="site-header">
        <div className="site-wrap site-nav">
          <a href="#inicio"><img className="site-logo" src={logo} alt="Calcula Aí" width="160" height="50" /></a>
          <nav aria-label="Navegação principal">
            <a href="#produto">O sistema</a>
            <a href="#planos">Planos</a>
            <Link className="site-button site-button-outline" to="/auth">Entrar</Link>
          </nav>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1}>
        <section className="site-hero" aria-labelledby="site-title">
          <div className="site-wrap site-hero-layout">
            <div className="site-hero-copy">
              <p className="site-hero-eyebrow">Calcula Aí · Gestão para negócios de alimentação</p>
              <h1 id="site-title">
                Precificação de alimentos.<br />
                <span>Saiba quanto sobra.</span>
              </h1>
              <p className="site-lead">
                Com a Calcula Aí, calcule o custo das receitas e o preço de venda com ficha técnica,
                markup e controle de estoque. Para docerias e restaurantes que querem vender com mais clareza.
              </p>
              <div className="site-actions">
                <a className="site-button" href="#planos">Ver planos <ArrowRight size={18} aria-hidden="true" /></a>
                <a className="site-text-link" href="#produto">Explorar recursos</a>
              </div>
              <p className="site-hero-caption">Descubra quanto custa sua receita.</p>
            </div>
            <HomeMascots />
          </div>
        </section>

        <section className="site-section" aria-labelledby="site-challenges-title">
          <div className="site-wrap">
            <h2 id="site-challenges-title">Seu negócio merece mais <span>do que achismo.</span></h2>
            <div className="site-grid site-challenges">
              {challenges.map(([title, text]) => <article key={title}><h3>{title}</h3><p>{text}</p></article>)}
            </div>
          </div>
        </section>

        <section id="produto" className="site-section site-soft" aria-labelledby="site-product-title">
          <div className="site-wrap">
            <h2 id="site-product-title">Ficha técnica, custos e preços conectados.</h2>
            <div className="site-features">
              {features.map(([Icon, title, text]) => (
                <article className="site-card" key={title}>
                  <span className="site-icon"><Icon size={21} aria-hidden="true" /></span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
            <ul className="site-segments" aria-label="Segmentos atendidos">
              {segments.map((segment) => <li key={segment}>{segment}</li>)}
            </ul>
          </div>
        </section>

        <section className="site-section" aria-labelledby="site-start-title">
          <div className="site-wrap">
            <h2 id="site-start-title">Um caminho simples para começar.</h2>
            <ol className="site-grid site-steps">
              {gettingStarted.map(([title, text]) => <li className="site-card" key={title}><h3>{title}</h3><p>{text}</p></li>)}
            </ol>
          </div>
        </section>

        <PublicPlans search={search} />

        <section id="sobre" className="site-section" aria-labelledby="site-about-title">
          <div className="site-wrap site-grid site-about">
            <h2 id="site-about-title">Cozinha e tecnologia, mais próximas.</h2>
            <div><h3>Guilherme Gottardi</h3><p>Cofundador, cozinha e gestão operacional.</p></div>
            <div><h3>Matheus Dorta</h3><p>Cofundador, administração e desenvolvimento.</p></div>
          </div>
        </section>

        <section id="perguntas" className="site-section site-soft" aria-labelledby="site-faq-title">
          <div className="site-wrap site-faq">
            <h2 id="site-faq-title">Perguntas frequentes</h2>
            <div>
              {questions.map(([question, answer]) => (
                <details key={question}>
                  <summary>{question}<ChevronDown size={18} aria-hidden="true" /></summary>
                  <p>{answer}</p>
                </details>
              ))}
              {country === 'BR' && (
                <details>
                  <summary>O que é a Análise do Negócio?<ChevronDown size={18} aria-hidden="true" /></summary>
                  <p>É um encontro durante a assinatura anual para revisar seus custos, preços e os números cadastrados. O agendamento é feito após a contratação.</p>
                </details>
              )}
            </div>
          </div>
        </section>

        <section id="guias" className="site-section" aria-labelledby="site-guides-title">
          <div className="site-wrap">
            <h2 id="site-guides-title">Entenda os números da sua cozinha.</h2>
            <div className="site-grid">
              {guides.map(([id, title, text]) => <article className="site-card" id={id} key={id}><h3>{title}</h3><p>{text}</p></article>)}
            </div>
          </div>
        </section>

        <section className="site-section site-closing" aria-labelledby="site-cta-title">
          <div className="site-wrap">
            <h2 id="site-cta-title">Calcule o custo da sua primeira receita.</h2>
            <a className="site-button" href="#planos">Ver planos <ArrowRight size={18} aria-hidden="true" /></a>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="site-wrap site-footer-layout">
          <a href="#inicio"><img className="site-logo" src={logo} alt="Calcula Aí" width="160" height="50" /></a>
          <nav aria-label="Rodapé">
            <Link to="/termos-de-uso">Termos de Uso</Link>
            <Link to="/politica-de-privacidade">Privacidade</Link>
            <ManageCookiesButton className="site-footer-button" />
            <a href="https://www.instagram.com/calculaaii">Instagram</a>
            <a href="mailto:calculaai.adm@gmail.com">E-mail</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
