import { errorMessage } from '@/lib/errors';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Mail,
  Lock,
  ArrowRight,
  Shield,
  CheckCircle,
  Users,
  KeyRound,
  RefreshCw,
  Eye,
  EyeOff,
  Moon,
  Sun,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useNavigate, useSearchParams, Link, Navigate } from 'react-router-dom';
import { acquisitionDestination, consumeAcquisition, rememberAcquisition } from '@/lib/acquisition';
import { useTranslation } from 'react-i18next';
import { ManageCookiesButton } from '@/components/legal/CookieBanner';
import { AuthAnimation } from '@/components/AuthAnimation';
import authLogo from '@/assets/logo-calculaai-auth.webp';
import './Auth.css';


interface InputFieldProps {
  id: string; label: string; icon: import('lucide-react').LucideIcon;
  type?: React.HTMLInputTypeAttribute; placeholder?: string; value: string;
  onChange: React.ChangeEventHandler<HTMLInputElement>; showPassword?: boolean;
  onTogglePassword?: () => void; required?: boolean; compact?: boolean;
}

const InputField = ({ id, label, icon: Icon, type = 'text', placeholder, value, onChange, showPassword, onTogglePassword, required = true, compact = false }: InputFieldProps) => (
  <div className={`min-w-0 group ${compact ? 'space-y-1' : 'space-y-1.5'}`}>
    <Label htmlFor={id} className="text-base font-medium">{label}</Label>
    <div className="relative">
      <div className={`absolute inset-y-0 left-0 flex items-center pl-[12px] sm:pl-3.5 pointer-events-none ${type === 'email' ? 'max-[360px]:hidden' : ''}`}>
        <Icon className="h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
      </div>
      <Input
        id={id}
        name={id}
        autoComplete={onTogglePassword ? 'current-password' : id === 'email' ? 'username' : 'email'}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        type={showPassword !== undefined ? (showPassword ? 'text' : 'password') : type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className={`${type === 'email' ? 'max-[360px]:px-[12px]' : ''} pl-[44px] sm:pl-11 py-1 ${onTogglePassword ? 'pr-[52px]' : ''} ${compact ? 'h-11' : 'h-[52px]'} rounded-[14px] bg-background dark:bg-black border-border/60 focus:border-primary/60 focus:ring-2 focus:ring-primary/15 transition-all text-base md:text-base`}
        required={required}
      />
      {onTogglePassword && (
        <button
          type="button"
          onClick={onTogglePassword}
          aria-controls={id}
          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
          className="absolute inset-y-0 right-0 flex w-[48px] items-center justify-center rounded-xl text-foreground focus-visible:ring-2 focus-visible:ring-primary"
        >
          {showPassword ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
        </button>
      )}
    </div>
  </div>
);

const GoogleButton = ({ label, onClick, loading, compact = false }: { label: string; onClick: () => void; loading: boolean; compact?: boolean }) => (
  <Button type="button" onClick={onClick} disabled={loading} variant="outline" className={`auth-google-button w-full ${compact ? 'h-11' : 'h-[52px]'} rounded-[14px] border-border/60 dark:bg-black hover:bg-muted/40 dark:hover:bg-white/5 transition-all text-sm font-medium`}>
    <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
    <span className="min-w-0">{label}</span>
  </Button>
);

const Auth = () => {
  const { t } = useTranslation();
  const { resolvedTheme, setTheme } = useTheme();
  const pageRef = useRef<HTMLDivElement>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showLoginResend, setShowLoginResend] = useState(false);

  const { user, signIn, signInWithGoogle, resetPassword, resendConfirmation } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [searchParams] = useSearchParams();
  const query = searchParams.toString();
  useLayoutEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    let hasInteracted = false;
    const resetScroll = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    // Restored/programmatic field focus must not skip the video or open the
    // mobile keyboard. A tap or keyboard action immediately enables normal focus.
    const releaseAutomaticFocus = (target: EventTarget | null) => {
      if (!hasInteracted && target instanceof HTMLElement && pageRef.current?.contains(target) &&
          target.matches('input, textarea, select, [contenteditable="true"]')) {
        target.blur();
        resetScroll();
      }
    };
    const allowFocus = () => { hasInteracted = true; };
    const onFocus = (event: FocusEvent) => releaseAutomaticFocus(event.target);
    const resetEntry = () => {
      hasInteracted = false;
      releaseAutomaticFocus(document.activeElement);
      resetScroll();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLoading(false);
      if (event.persisted || !hasInteracted) resetEntry();
    };
    window.addEventListener('pointerdown', allowFocus, true);
    window.addEventListener('touchstart', allowFocus, { capture: true, passive: true });
    window.addEventListener('keydown', allowFocus, true);
    document.addEventListener('focusin', onFocus, true);
    window.addEventListener('pageshow', onPageShow);
    resetEntry();
    return () => {
      window.history.scrollRestoration = previousRestoration;
      window.removeEventListener('pointerdown', allowFocus, true);
      window.removeEventListener('touchstart', allowFocus, true);
      window.removeEventListener('keydown', allowFocus, true);
      document.removeEventListener('focusin', onFocus, true);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);
  useEffect(() => { rememberAcquisition(query); }, [query]);
  useEffect(() => {
    if (user && !loading && (new URLSearchParams(query).get('source') === 'landing' || new URLSearchParams(query).get('trial') === '1')) {
      const target = acquisitionDestination(query);
      consumeAcquisition();
      navigate(target, { replace: true });
    }
  }, [user, loading, query, navigate]);
  const completeAuth = () => {
    const target = acquisitionDestination(query);
    consumeAcquisition();
    navigate(target, { replace: true });
  };
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await signIn(loginEmail, loginPassword);
      if (error) {
        let errorMessage = t('auth.checkCredentials');
        if (error.message.includes('Invalid login credentials')) {
          errorMessage = t('auth.wrongEmailPassword');
        } else if (error.message.includes('Email not confirmed')) {
          errorMessage = t('auth.emailNotConfirmedDesc');
          setShowLoginResend(true);
        }
        toast({ title: t('auth.loginError'), description: errorMessage, variant: 'destructive' });
        return;
      }
      toast({ title: t('auth.loginSuccess'), description: t('auth.welcomeBack') });
      completeAuth();
    } catch (error: unknown) {
      toast({ title: t('auth.unexpectedError'), description: errorMessage(error) || t('auth.tryAgain'), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await resetPassword(resetEmail);
      if (error) throw error;
      toast({ title: t('auth.emailSent'), description: t('auth.checkYourInbox') });
      setShowForgotPassword(false);
      setResetEmail('');
    } catch (error: unknown) {
      toast({ title: t('auth.sendError'), description: errorMessage(error) || t('auth.tryAgain'), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleLoginResend = async () => {
    if (!loginEmail) {
      toast({ title: t('auth.emailNeeded'), description: t('auth.fillEmail'), variant: 'destructive' });
      return;
    }
    setLoading(true);
    try {
      const { error } = await resendConfirmation(loginEmail);
      if (error) throw error;
      toast({ title: t('auth.emailResent'), description: t('auth.checkYourBox') });
    } catch (error: unknown) {
      toast({ title: t('common.error'), description: errorMessage(error) || t('auth.tryAgain'), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    try {
      const { error, openedInNewTab } = await signInWithGoogle();
      if (error) throw error;
      if (openedInNewTab) {
        toast({ title: 'Continue na nova aba', description: 'Conclua o login com o Google e continue usando o aplicativo por lá.' });
      }
    } catch (error: unknown) {
      toast({ title: t('auth.googleError'), description: errorMessage(error) || t('auth.tryAgain'), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  if (!user && searchParams.get('mode') === 'signup') {
    return <Navigate replace to="/#planos" />;
  }

  const Divider = () => (
    <div className="auth-divider relative my-4">
      <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border/40" /></div>
      <div className="relative flex justify-center text-xs uppercase"><span className="bg-card dark:bg-zinc-950 px-3 text-muted-foreground">{t('auth.or')}</span></div>
    </div>
  );

  return (
    <div ref={pageRef} className="auth-page relative w-full min-w-0 min-h-screen m-0 p-0 overflow-x-clip bg-[#f5f6ff] dark:bg-black text-foreground">
      {/* Fundo decorativo suave */}
      <div className="absolute inset-0 hidden overflow-hidden pointer-events-none z-0 lg:block dark:hidden" aria-hidden="true">
        <div className="absolute -top-1/4 -left-[10%] w-[600px] h-[600px] rounded-full bg-[#0483e4]/15 blur-[120px]" />
        <div className="absolute top-1/3 left-1/3 w-[500px] h-[500px] rounded-full bg-[#7328b1]/12 blur-[120px]" />
        <div className="absolute -bottom-1/4 left-1/4 w-[500px] h-[500px] rounded-full bg-[#dd0b52]/10 blur-[120px]" />
        <div className="absolute top-1/4 -right-[10%] w-[500px] h-[500px] rounded-full bg-[#f96e0c]/10 blur-[120px]" />
      </div>

      {/* Display preferences */}
      <div className="auth-preferences absolute top-[16px] right-[16px] z-30 flex items-center gap-[8px]">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-[44px] w-[44px] rounded-full bg-background/80 dark:bg-black/80 text-foreground backdrop-blur-md"
          aria-label={resolvedTheme === 'dark' ? t('header.lightMode') : t('header.darkMode')}
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        >
          {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <LanguageSelector />
      </div>

      {/* ============ AUTH — centralizado ============ */}
      <div className="auth-shell relative z-10 flex min-h-screen items-start justify-center p-3 lg:items-center sm:p-6 lg:p-8">
        <div className="auth-panel relative grid min-w-0 w-full grid-cols-1 max-w-[560px] overflow-hidden rounded-[30px] border border-white/80 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-[0_30px_90px_-38px_rgba(61,45,120,0.45)] dark:shadow-none animate-fade-in lg:max-w-[1180px] lg:grid-cols-[1fr_0.9fr]">

          {/* On desktop the video sets the panel height; long forms scroll within their own column. */}
          <section className="relative min-w-0">
            <div className={`auth-form-scroll flex flex-col justify-center px-5 sm:px-10 lg:absolute lg:inset-0 lg:justify-start lg:overflow-y-auto lg:px-14 xl:px-16 py-8 sm:py-10 lg:py-8`}>
            <div className={`auth-form-content mx-auto w-full max-w-[430px] lg:my-auto space-y-5`}>

            {/* Logo */}
            <div className="flex justify-center">
              <img
                src={authLogo}
                alt="CalculaAi"
                width={512}
                height={161}
                {...{ fetchpriority: 'high' }}
                className="auth-logo h-12 sm:h-14 w-auto"
              />
            </div>
            <p className="text-center text-sm text-muted-foreground -mt-2">
              {t('auth.smartPricing')}
            </p>


            {/* Auth Card */}
            <Card className="overflow-hidden rounded-[24px] border border-slate-200/80 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-[0_18px_55px_-35px_rgba(20,25,60,0.45)] dark:shadow-none">
              <div className="h-1 bg-gradient-brand-horizontal" />

              <CardContent className={`auth-card-body p-5 sm:p-7`}>
                {showForgotPassword ? (
                  <div className="space-y-5 animate-fade-in">
                    <div className="text-center space-y-2">
                      <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
                        <KeyRound className="h-6 w-6 text-primary" />
                      </div>
                      <h3 className="text-lg font-semibold font-display">{t('auth.recoverPassword')}</h3>
                      <p className="text-base text-muted-foreground">{t('auth.recoverInstructions')}</p>
                    </div>

                    <form onSubmit={handleForgotPassword} className="space-y-4">
                      <InputField id="resetEmail" label={t('auth.email')} icon={Mail} type="email" placeholder={t('auth.emailPlaceholder')} value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} />

                      <Button type="submit" disabled={loading} className="w-full h-[54px] rounded-[14px] bg-gradient-brand-horizontal text-white font-semibold hover:brightness-110 hover:-translate-y-0.5 transition-all shadow-[0_10px_30px_-10px_hsl(var(--primary)/0.5)]">
                        {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><Mail className="h-4 w-4 mr-2" />{t('auth.sendInstructions')}</>}
                      </Button>

                      <Button type="button" variant="ghost" onClick={() => setShowForgotPassword(false)} className="w-full text-sm">
                        {t('auth.backToLogin')}
                      </Button>
                    </form>
                  </div>
                ) : (
                  <div className="space-y-4">
                      <form onSubmit={handleLogin} className="space-y-4">
                        <InputField id="email" label={t('auth.email')} icon={Mail} type="email" placeholder={t('auth.emailPlaceholder')} value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} />
                        <InputField id="password" label={t('auth.password')} icon={Lock} placeholder={t('auth.passwordPlaceholder')} value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} showPassword={showLoginPassword} onTogglePassword={() => setShowLoginPassword(!showLoginPassword)} />

                        <Button type="submit" disabled={loading} className="w-full h-[54px] rounded-[14px] bg-gradient-brand-horizontal text-white font-semibold hover:brightness-110 hover:-translate-y-0.5 transition-all shadow-[0_10px_30px_-10px_hsl(var(--primary)/0.5)]">
                          {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><span>{t('auth.login')}</span><ArrowRight className="h-4 w-4 ml-2" /></>}
                        </Button>

                        <Divider />
                        <GoogleButton label={t('auth.loginWithGoogle')} onClick={handleGoogleLogin} loading={loading} />

                        <div className="text-center">
                          <Button type="button" variant="link" onClick={() => setShowForgotPassword(true)} className="text-secondary dark:text-primary text-sm h-auto p-0 underline underline-offset-4">
                            {t('auth.forgotPassword')}
                          </Button>
                        </div>

                        {showLoginResend && (
                          <div className="p-3 bg-orange/5 border border-orange/20 rounded-xl space-y-2 animate-fade-in">
                            <p className="text-sm font-medium">{t('auth.emailNotConfirmed')}</p>
                            <p className="text-xs text-muted-foreground">{t('auth.checkInbox')}</p>
                            <Button type="button" onClick={handleLoginResend} disabled={loading} variant="outline" size="sm" className="w-full rounded-lg border-orange/30 text-sm">
                              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />{t('auth.resendConfirmation')}
                            </Button>
                          </div>
                        )}
                      </form>
                    <Link className="flex min-h-[44px] items-center justify-center text-center text-base font-medium text-secondary dark:text-primary underline underline-offset-4" to="/#planos">Ainda não assina? Ver planos</Link>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Trust indicators */}
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground lg:justify-start">
              <div className="flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-primary" />
                <span>{t('auth.secureData')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle className="h-3.5 w-3.5 text-emerald-500" />
                <span>{t('auth.sslCertified')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-secondary" />
                <span>{t('auth.companies')}</span>
              </div>
            </div>

            <div className="text-center lg:text-left">
              <ManageCookiesButton className="min-h-[44px] text-sm text-muted-foreground underline underline-offset-2" />
            </div>
            <p className="text-center text-[11px] text-muted-foreground/60 lg:text-left">
              {t('auth.copyright')}
            </p>
            </div>
            </div>
          </section>

          <aside className="order-first flex min-w-0 items-center overflow-hidden bg-[#fff7f1] dark:bg-zinc-950 lg:order-none" aria-label="Mascote da Calcula Aí na cozinha">
            <AuthAnimation />
          </aside>
        </div>
      </div>
    </div>

  );
};

export default Auth;
