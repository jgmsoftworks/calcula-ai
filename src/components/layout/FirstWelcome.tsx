import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CirclePlay, MessageCircle, PanelLeft, Sparkle, X } from 'lucide-react';
import { useOptimizedUserConfigurations } from '@/hooks/useOptimizedUserConfigurations';
import './first-welcome.css';

const welcomeKey = 'calculeco_welcome_v1';
type WelcomeProps = { support: boolean; admin: boolean };

export function FirstWelcome(props: WelcomeProps) {
  const { loadConfiguration, saveConfiguration } = useOptimizedUserConfigurations();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void loadConfiguration<{ seen: boolean }>(welcomeKey).then((value) => {
      if (active) setOpen(!value?.seen);
    });
    return () => {
      active = false;
    };
  }, [loadConfiguration]);

  function dismiss() {
    setOpen(false);
    // A failed save must not prevent the visitor from using the app.
    void saveConfiguration(welcomeKey, { seen: true }).catch(() => undefined);
  }

  return open ? <WelcomeDialog {...props} dismiss={dismiss} /> : null;
}

function WelcomeDialog({ support, admin, dismiss }: WelcomeProps & { dismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);

  function finish(tutorial = false) {
    dismiss();
    const params = new URLSearchParams(search);
    if (!tutorial && !params.has('welcome')) return;
    params.delete('welcome');
    navigate(tutorial ? '/tutorial' : { pathname, search: params.toString(), hash }, { replace: true });
  }

  return (
    <dialog
      ref={ref}
      className="first-welcome"
      aria-labelledby="welcome-heading"
      onCancel={(event) => {
        event.preventDefault();
        finish();
      }}
    >
      <div className="fw-hero">
        <div className="fw-art" aria-hidden="true">
          <Sparkle size={23} />
          <Sparkle size={12} />
          <Sparkle size={15} />
          <div className="fw-chef" />
        </div>
        <button className="fw-close" type="button" aria-label="Fechar boas-vindas" onClick={() => finish()}>
          <X size={18} />
        </button>
        <p className="fw-hello">
          Oi, tudo bem? <span aria-hidden="true">👋</span>
        </p>
        <h1 tabIndex={-1} id="welcome-heading">
          Seja muito mais que
          <br />
          bem-vindo à <span>Calcula Aí!</span>
        </h1>
        <p className="fw-intro">É um prazer ter você por aqui!</p>
      </div>
      <div className="fw-content">
        <div className="fw-tip">
          <div>
            <PanelLeft />
          </div>
          <section>
            <h2>Menu principal</h2>
            <p className="fw-wide">
              No menu à esquerda, você encontra suas receitas, o estoque e a precificação.
            </p>
            <p className="fw-narrow">
              Abra o menu no alto à esquerda para acessar receitas, estoque e precificação.
            </p>
          </section>
        </div>
        <div className="fw-tip fw-video">
          <div>
            <CirclePlay />
          </div>
          <section>
            <h2>Tutoriais em vídeo</h2>
            {admin ? (
              <p>Selecione “Ver tutoriais” abaixo para acessar as aulas da plataforma.</p>
            ) : (
              <>
                <p className="fw-desktop">
                  Clique no ícone de vídeo no canto superior direito para aprender a usar a plataforma passo
                  a passo.
                </p>
                <p className="fw-mobile">
                  Toque no perfil, no alto à direita, e escolha Tutoriais para ver o passo a passo.
                </p>
              </>
            )}
          </section>
        </div>
        {support && (
          <div className="fw-tip fw-support">
            <div>
              <MessageCircle />
            </div>
            <section>
              <h2>Suporte pelo WhatsApp</h2>
              <p>Ficou com alguma dúvida? Fale com a gente pelo botão verde no canto superior direito.</p>
            </section>
          </div>
        )}
        <div className="fw-buttons">
          <button type="button" onClick={() => finish(true)}>
            <CirclePlay size={18} /> Ver tutoriais
          </button>
          <button type="button" onClick={() => finish()}>
            Vamos começar <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </dialog>
  );
}
