import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';

const FEATURES = [
  [
    'receitas',
    'Fichas técnicas',
    'Padronize ingredientes e receitas. Veja de onde vem o custo de cada preparo.',
  ],
  [
    'custos',
    'Custos da operação',
    'Organize despesas, folha e encargos para considerar a realidade da empresa.',
  ],
  ['estoque', 'Estoque', 'Acompanhe entradas, saídas e histórico de movimentações.'],
  [
    'precificacao',
    'Precificação',
    'Transforme os custos de cada receita em uma base clara para definir seu preço de venda.',
  ],
  [
    'markup',
    'Markup',
    'Seu número mágico: um multiplicador que ajuda a definir preços com base nos custos, nas despesas e na margem desejada.',
  ],
  [
    'produtividade',
    'Produtividade',
    'Meça a produtividade da sua cozinha e acompanhe o desempenho da produção.',
  ],
  [
    'rotina',
    'Rotina da cozinha',
    'Organize tarefas, acompanhe o que foi feito e verifique se a rotina está sendo cumprida.',
  ],
] as const;

export function FeatureCarousel() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [viewportRef, carousel] = useEmblaCarousel({
    loop: true,
    align: 'center',
    duration: reducedMotion ? 0 : 38,
  });
  const running = !paused && inView && pageVisible && !interacting && !reducedMotion;

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(motion.matches);
    const updateVisibility = () => setPageVisible(!document.hidden);
    updateMotion();
    updateVisibility();
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting && entry.intersectionRatio >= 0.3),
      { threshold: [0, 0.3] },
    );
    if (rootRef.current) observer.observe(rootRef.current);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  useEffect(() => {
    if (!carousel) return;
    const update = () => setSelected(carousel.selectedScrollSnap());
    const startInteraction = () => setPaused(true);
    update();
    carousel.on('select', update).on('reInit', update).on('pointerDown', startInteraction);
    return () => {
      carousel.off('select', update).off('reInit', update).off('pointerDown', startInteraction);
    };
  }, [carousel]);

  useEffect(() => {
    if (!carousel || !running) return;
    const timer = window.setTimeout(() => carousel.scrollNext(), 6500);
    return () => window.clearTimeout(timer);
  }, [carousel, running, selected]);

  function goTo(index: number) {
    setPaused(true);
    carousel?.scrollTo(index, reducedMotion);
  }

  return (
    <div
      ref={rootRef}
      className="site-feature-carousel"
      role="region"
      aria-roledescription="carrossel"
      aria-label="Recursos da Calcula Aí"
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) setPaused(true);
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          goTo((selected + (event.key === 'ArrowRight' ? 1 : -1) + FEATURES.length) % FEATURES.length);
        }
      }}
    >
      <div
        className="site-feature-viewport"
        ref={viewportRef}
        onMouseEnter={() => setInteracting(true)}
        onMouseLeave={() => setInteracting(false)}
      >
        <div className="site-feature-track">
          {FEATURES.map(([key, title, description], index) => (
            <article
              className="site-feature-slide"
              data-active={selected === index}
              key={key}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} de ${FEATURES.length}: ${title}`}
            >
              <div className="site-feature-art">
                <img
                  src={`/images/recursos/${key}-840.webp`}
                  srcSet={`/images/recursos/${key}-480.webp 480w, /images/recursos/${key}-840.webp 840w`}
                  sizes="(max-width: 640px) 85vw, (max-width: 1100px) 430px, 400px"
                  alt=""
                  width="840"
                  height="1050"
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                />
                <div className="sr-only">
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
      <div className="site-feature-controls">
        <button
          type="button"
          aria-label="Recurso anterior"
          onClick={() => goTo((selected + FEATURES.length - 1) % FEATURES.length)}
        >
          <ChevronLeft size={20} />
        </button>
        <div className="site-feature-dots" role="group" aria-label="Escolher recurso">
          {FEATURES.map(([key, title], index) => (
            <button
              key={key}
              type="button"
              aria-label={`Mostrar ${title}`}
              aria-current={selected === index ? 'true' : undefined}
              onClick={() => goTo(index)}
            >
              <span />
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Próximo recurso"
          onClick={() => goTo((selected + 1) % FEATURES.length)}
        >
          <ChevronRight size={20} />
        </button>
        {!reducedMotion && (
          <button
            type="button"
            aria-label={paused ? 'Retomar apresentação' : 'Pausar apresentação'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
        )}
      </div>
      <p className="sr-only" aria-live={!running ? 'polite' : 'off'} aria-atomic="true">
        <span>
          {String(selected + 1).padStart(2, '0')} / {String(FEATURES.length).padStart(2, '0')}
        </span>
        {FEATURES[selected][1]}
      </p>
    </div>
  );
}
