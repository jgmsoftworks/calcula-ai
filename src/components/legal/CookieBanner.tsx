import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useCookieConsent } from '@/hooks/useCookieConsent';

export function CookieBanner() {
  const { openPreferences, showPreferences } = useCookieConsent();

  useEffect(() => {
    const h = () => openPreferences();
    window.addEventListener('open-cookie-preferences', h);
    return () => window.removeEventListener('open-cookie-preferences', h);
  }, [openPreferences]);

  return showPreferences ? <CookiePreferencesDialog /> : null;
}

function CookiePreferencesDialog() {
  const { consent, closePreferences, rejectAll, saveCustom } = useCookieConsent();
  const [analytics, setAnalytics] = useState(consent?.analytics ?? false);
  const [marketing, setMarketing] = useState(consent?.marketing ?? false);
  const [busy, setBusy] = useState(false);

  const handle = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && closePreferences()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Preferências de cookies
          </DialogTitle>
          <DialogDescription>
            Escolha quais cookies você autoriza. Você pode mudar de ideia a qualquer momento. Saiba mais na{' '}
            <Link to="/cookies" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Política de Cookies</Link>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {/* Necessários */}
          <div className="flex items-start justify-between gap-4 p-3 rounded-xl bg-muted/30">
            <div className="space-y-1">
              <p className="text-sm font-semibold">Necessários</p>
              <p className="text-xs text-muted-foreground">
                Essenciais para login, segurança e funcionamento básico do sistema. Não podem ser desativados.
              </p>
            </div>
            <Switch checked disabled aria-label="Cookies necessários (sempre ativos)" />
          </div>

          {/* Analytics */}
          <div className="flex items-start justify-between gap-4 p-3 rounded-xl bg-muted/30">
            <div className="space-y-1">
              <p className="text-sm font-semibold">Análise de uso</p>
              <p className="text-xs text-muted-foreground">
                Google Analytics 4 com IP anonimizado. Nos ajuda a entender como o app é usado e melhorar
                funcionalidades.
              </p>
            </div>
            <Switch checked={analytics} onCheckedChange={setAnalytics} aria-label="Cookies de análise" />
          </div>

          {/* Marketing */}
          <div className="flex items-start justify-between gap-4 p-3 rounded-xl bg-muted/30">
            <div className="space-y-1">
              <p className="text-sm font-semibold">Marketing</p>
              <p className="text-xs text-muted-foreground">
                Permite informar à Meta a compra confirmada, o valor e a moeda para medir nossos anúncios.
              </p>
            </div>
            <Switch checked={marketing} onCheckedChange={setMarketing} aria-label="Cookies de marketing" />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={() => handle(rejectAll).then(closePreferences)}
            disabled={busy}
            className="rounded-xl"
          >
            Recusar opcionais
          </Button>
          <Button
            onClick={() => handle(() => saveCustom(analytics, marketing)).then(closePreferences)}
            disabled={busy}
            className="rounded-xl bg-gradient-brand text-white hover:opacity-90"
          >
            Salvar preferências
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Botão reutilizável para o footer ou página /minha-privacidade */
export function ManageCookiesButton({ className }: { className?: string }) {
  const { openPreferences } = useCookieConsent();
  return (
    <button
      type="button"
      onClick={openPreferences}
      className={className ?? 'text-xs text-muted-foreground hover:text-primary underline underline-offset-2'}
    >
      Gerenciar cookies
    </button>
  );
}
