import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Calculator,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Coins,
  Package,
  Percent,
  CakeSlice,
  ChefHat,
  MoveRight,
} from 'lucide-react';
import logo from '@/assets/logo-calculaai-auth.webp';
import desktopMascotVideo from '@/assets/hero-calculaai-desktop-loop.mp4';
import mobileMascotVideo from '@/assets/hero-calculaai-mobile-loop.mp4';
import desktopMascotPoster from '@/assets/hero-calculaai-desktop-poster.webp';
import mobileMascotPoster from '@/assets/hero-calculaai-mobile-poster.webp';
import { ManageCookiesButton } from '@/components/legal/CookieBanner';
import { PlanCard } from '@/components/planos/PlanCard';
import { useBusinessRegion } from '@/contexts/BusinessRegionContext';
import { planPriceAvailable, precoDoPlano, usePlanos } from '@/hooks/usePlanos';
import type { Billing, PlanSlug } from '@/hooks/usePlanos';
import { useVisibleLoopVideo } from '@/hooks/useVisibleLoopVideo';
import './PublicHome.css';

const mobileMascots = { src: mobileMascotVideo, media: '(max-width: 800px)' };

function SliceExample() {
  const { country } = useBusinessRegion();
  const [price, setPrice] = useState(1800);
  const format = new Intl.NumberFormat(country === 'PT' ? 'pt-PT' : 'pt-BR', {
    style: 'currency',
    currency: country === 'PT' ? 'EUR' : 'BRL',
  });
  const money = (cents: number) => format.format(cents / 100);
  const fee = Math.round(price * 0.05);
  const remaining = price - 600 - 100 - fee;
  return (
    <section className="site-section site-example" id="simulador" aria-labelledby="example-title">
      <div className="site-wrap site-pair">
        <div>
          <p className="site-label">Simule uma venda</p>
          <h2 id="example-title">
            Uma fatia de bolo.
            <br />
            <span>Quanto sobra?</span>
          </h2>
          <p className="site-lead">
            Mude o preço da fatia e veja quanto fica para pagar as despesas fixas e gerar lucro.
          </p>
          <a className="site-text-link" href="#produto">
            Conhecer o sistema <MoveRight size={18} aria-hidden="true" />
          </a>
        </div>
        <div className="site-receipt">
          <div className="site-recipe">
            <CakeSlice aria-hidden="true" /> Bolo de chocolate <small>1 fatia</small>
          </div>
          <label htmlFor="slice-price">
            Preço de venda <strong>{money(price)}</strong>
          </label>
          <input
            type="range"
            min="800"
            max="3200"
            step="50"
            value={price}
            id="slice-price"
            aria-valuetext={money(price)}
            onChange={(event) => setPrice(Number(event.target.value))}
          />
          <dl>
            <div>
              <dt>Ingredientes</dt>
              <dd>{money(600)}</dd>
            </div>
            <div>
              <dt>Embalagem</dt>
              <dd>{money(100)}</dd>
            </div>
            <div>
              <dt>Taxa de venda (5%)</dt>
              <dd>{money(fee)}</dd>
            </div>
          </dl>
          <div className="site-result">
            Sobra por fatia <output htmlFor="slice-price">{money(remaining)}</output>
          </div>
          <p>Exemplo ilustrativo, antes das despesas fixas.</p>
        </div>
      </div>
    </section>
  );
}

const features = [
  [
    ClipboardList,
    'Fichas técnicas',
    'Padronize ingredientes, preparo e rendimento. Confira o custo de cada receita.',
  ],
  [Coins, 'Custos da operação', 'Reúna despesas fixas, folha de pagamento e encargos de venda.'],
  [Package, 'Estoque', 'Acompanhe entradas, saídas, perdas e o histórico de movimentações.'],
  [Calculator, 'Precificação', 'Calcule o preço por produto e compare o resultado em cada canal de venda.'],
  [Percent, 'Markup', 'Considere despesas, taxas e margem desejada ao formar o preço.'],
  [BarChart3, 'Produtividade', 'Acompanhe o desempenho da produção e o que sai da cozinha.'],
  [CalendarDays, 'Rotina da cozinha', 'Organize o cronograma e acompanhe as tarefas da equipe.'],
] as const;

const segments = [
  'Docerias',
  'Restaurantes',
  'Hamburguerias',
  'Pizzarias',
  'Bares',
  'Food trucks',
  'Cozinhas industriais',
];

const gettingStarted = [
  ['Escolha seu plano', 'Compare os limites, escolha a cobrança mensal ou anual e pague pela Stripe.'],
  [
    'Acesse sua conta',
    'Enviamos o acesso ao e-mail da compra. Se a conta for nova, troque a senha temporária ao entrar.',
  ],
  ['Calcule sua primeira receita', 'Cadastre os ingredientes e confira o custo e o preço de venda.'],
];

const questions = [
  [
    'Como começo a usar?',
    'Escolha o plano e pague pela Stripe. Após a confirmação, enviamos as instruções para o e-mail usado na compra. Se já tiver conta, use sua senha atual.',
  ],
  [
    'Serve para o meu tipo de negócio?',
    'A Calcula Aí atende negócios de alimentação que precisam organizar receitas, custos e estoque, como docerias, restaurantes, bares e operações de delivery.',
  ],
  [
    'Preciso entender de finanças?',
    'Você começa registrando ingredientes, receitas e despesas da sua operação. A plataforma organiza esses dados para ajudar na formação dos preços.',
  ],
  [
    'Como funciona a precificação?',
    'O sistema usa o custo da ficha técnica e as despesas e taxas do markup. A precisão do resultado depende dos dados que você cadastrar.',
  ],
  [
    'Consigo usar pelo celular?',
    'Sim. Acesse pelo navegador do celular, tablet ou computador com conexão à internet.',
  ],
  [
    'Quais planos incluem suporte?',
    'O suporte da plataforma está disponível no Profissional e no Empresarial. O Iniciante não inclui esse atendimento.',
  ],
  [
    'Qual é a diferença entre mensal e anual?',
    'Os limites são do plano escolhido. No mensal, você paga a cada mês. No anual, paga o total com desconto de uma só vez a cada ano.',
  ],
  [
    'Como funciona o cancelamento?',
    'Você gerencia sua assinatura no sistema. As condições de cancelamento e renovação estão nos Termos de Uso.',
  ],
];

const guides = [
  [
    'precificacao-de-alimentos',
    'Precificação de alimentos',
    'Parta do custo por porção. Inclua embalagem, despesas e taxas do canal de venda para saber quanto sobra no preço que você pratica.',
  ],
  [
    'ficha-tecnica-de-alimentos',
    'Ficha técnica de alimentos',
    'Registre os ingredientes, as quantidades e o rendimento do preparo. Com a ficha, você consegue repetir a receita e acompanhar o custo por porção.',
  ],
  [
    'cmv-restaurante',
    'CMV de restaurante',
    'O custo da mercadoria vendida indica quanto do faturamento foi usado nas mercadorias. Acompanhe o indicador por período para entender o impacto do estoque no resultado.',
  ],
];

const PAYMENT_LINKS: Record<PlanSlug, Record<Billing, string>> = {
  lite: {
    monthly: 'https://buy.stripe.com/00wbJ051ydakb4X1m17IY00',
    yearly: 'https://buy.stripe.com/8x25kCalSeeo3Cv8Ot7IY09',
  },
  professional: {
    monthly: 'https://buy.stripe.com/3cI6oGdy4b2c7SL0hX7IY0a',
    yearly: 'https://buy.stripe.com/9B63cudy4gmwb4X8Ot7IY0b',
  },
  enterprise: {
    monthly: 'https://buy.stripe.com/fZu28qalS5HS6OHd4J7IY0c',
    yearly: 'https://buy.stripe.com/fZu14m65Cgmwb4XggV7IY0d',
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
  const [billing, setBilling] = useState<Billing>('yearly');
  const { country } = useBusinessRegion();
  const { planos, loading, error, reload } = usePlanos();
  const hasAnnualAnalysis = country === 'BR';

  return (
    <section id="planos" className="site-section site-soft site-offer" aria-labelledby="site-plans-title">
      <div className="site-wrap plans-page">
        <h2 id="site-plans-title">O plano certo para o seu momento.</h2>
        <p className="site-intro">
          Escolha entre pagamento mensal e anual. Após a confirmação, você recebe o acesso no e-mail da
          compra.
        </p>
        {loading ? (
          <p role="status">Carregando planos…</p>
        ) : error || !planos.length ? (
          <div className="site-plan-fallback">
            <p>Consulte os planos também dentro da Calcula Aí.</p>
            <button type="button" className="site-button site-button-outline" onClick={reload}>
              Recarregar planos
            </button>
          </div>
        ) : (
          <>
            <div className="plans-billing" role="group" aria-label="Período da assinatura">
              <button
                type="button"
                aria-pressed={billing === 'monthly'}
                onClick={() => setBilling('monthly')}
              >
                Mensal
              </button>
              <button type="button" aria-pressed={billing === 'yearly'} onClick={() => setBilling('yearly')}>
                Anual
              </button>
            </div>
            <div className="plans-grid" aria-live="polite">
              {planos.map((plan) => {
                const price = precoDoPlano(plan, billing);
                const available = price > 0 && planPriceAvailable(plan, billing);
                return (
                  <PlanCard key={plan.id} plano={plan} billing={billing} publicOffer>
                    {available &&
                    country === 'BR' &&
                    plan.moeda.toUpperCase() === 'BRL' &&
                    PAYMENT_LINKS[plan.slug] ? (
                      <a className="plans-select-button" href={paymentUrl(search, plan.slug, billing)}>
                        Assinar {plan.nome_publico} <ArrowRight size={16} aria-hidden="true" />
                      </a>
                    ) : (
                      <Link className="plans-select-button" to="/auth">
                        Entrar
                      </Link>
                    )}
                  </PlanCard>
                );
              })}
            </div>
            <p className="site-plan-note">
              Pagamento seguro pela Stripe. Renovação automática{' '}
              {billing === 'yearly' ? 'anual, com cobrança do total em uma única vez.' : 'mensal.'}
              {billing === 'yearly' && hasAnnualAnalysis && ' Inclui 1 Análise do Negócio por ano.'}
            </p>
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
      <a className="site-skip" href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className="site-header">
        <div className="site-wrap site-nav">
          <a href="#inicio">
            <img className="site-logo" src={logo} alt="Calcula Aí" width="160" height="50" />
          </a>
          <nav aria-label="Navegação principal">
            <a href="#produto">O sistema</a>
            <a className="site-extra" href="#simulador">
              Simulador
            </a>
            <a href="#planos">Planos</a>
            <a className="site-extra" href="#perguntas">
              Dúvidas
            </a>
            <Link className="site-button site-button-outline" to="/auth">
              Entrar
            </Link>
          </nav>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1}>
        <section className="site-hero" aria-labelledby="site-title">
          <div className="site-wrap site-hero-layout">
            <div className="site-hero-copy">
              <p className="site-hero-eyebrow">
                <ChefHat size={18} aria-hidden="true" /> Precificação de alimentos
              </p>
              <h1 id="site-title">
                Você vende bem.
                <br />
                <span>Quanto sobra?</span>
              </h1>
              <p className="site-lead">
                Descubra o custo de cada receita, defina seu preço de venda e acompanhe o estoque da sua
                cozinha com a Calcula Aí.
              </p>
              <div className="site-actions">
                <a className="site-button" href="#planos">
                  Ver planos <ArrowRight size={18} aria-hidden="true" />
                </a>
                <a className="site-text-link" href="#simulador">
                  Simular uma venda
                </a>
              </div>
            </div>
            <HomeMascots />
          </div>
        </section>

        <ul className="site-wrap site-segments" aria-label="Segmentos atendidos">
          {segments.map((segment) => (
            <li key={segment}>{segment}</li>
          ))}
        </ul>
        <SliceExample />

        <section id="produto" className="site-section site-soft" aria-labelledby="site-product-title">
          <div className="site-wrap">
            <p className="site-label">O sistema</p>
            <h2 id="site-product-title">
              Da ficha técnica <span>ao preço de venda.</span>
            </h2>
            <div className="site-features">
              {features.map(([Icon, title, text]) => (
                <article className="site-card" key={title}>
                  <span className="site-icon">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="site-section" aria-labelledby="site-start-title">
          <div className="site-wrap">
            <p className="site-label">Primeiros passos</p>
            <h2 id="site-start-title">
              Sua primeira receita <span>na Calcula Aí.</span>
            </h2>
            <ol className="site-grid site-steps">
              {gettingStarted.map(([title, text], index) => (
                <li className="site-card" key={title}>
                  <div aria-hidden="true" className="site-step-chef" />
                  <small>0{index + 1}</small>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <PublicPlans search={search} />

        <section id="sobre" className="site-section" aria-labelledby="site-about-title">
          <div className="site-wrap site-grid site-about">
            <h2 id="site-about-title">Quem faz a Calcula Aí</h2>
            <div>
              <h3>Guilherme Gottardi</h3>
              <p>Cofundador, cozinha e gestão operacional.</p>
            </div>
            <div>
              <h3>Matheus Dorta</h3>
              <p>Cofundador, administração e desenvolvimento.</p>
            </div>
          </div>
        </section>

        <section id="perguntas" className="site-section site-soft" aria-labelledby="site-faq-title">
          <div className="site-wrap site-faq">
            <div>
              <p className="site-label">Dúvidas</p>
              <h2 id="site-faq-title">Perguntas frequentes</h2>
            </div>
            <div>
              {questions.map(([question, answer]) => (
                <details key={question}>
                  <summary>
                    {question}
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
              {country === 'BR' && (
                <details>
                  <summary>
                    O que é a Análise do Negócio?
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <p>
                    É um encontro durante a assinatura anual para revisar seus custos, preços e os números
                    cadastrados. O agendamento é feito após a contratação.
                  </p>
                </details>
              )}
            </div>
          </div>
        </section>

        <section id="guias" className="site-section" aria-labelledby="site-guides-title">
          <div className="site-wrap">
            <p className="site-label">Guia rápido</p>
            <h2 id="site-guides-title">Os números da sua cozinha.</h2>
            <div className="site-grid">
              {guides.map(([id, title, text]) => (
                <article className="site-card" id={id} key={id}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="site-section site-closing" aria-labelledby="site-cta-title">
          <div className="site-wrap">
            <h2 id="site-cta-title">Comece pela receita que você mais vende.</h2>
            <a className="site-button" href="#planos">
              Ver planos <ArrowRight size={18} aria-hidden="true" />
            </a>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="site-wrap site-footer-layout">
          <a href="#inicio">
            <img className="site-logo" src={logo} alt="Calcula Aí" width="160" height="50" />
          </a>
          <nav aria-label="Rodapé">
            <a href="#sobre">Sobre</a>
            <a href="#guias">Guias</a>
            <a href="#perguntas">Dúvidas</a>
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
