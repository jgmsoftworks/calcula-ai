import { useState } from 'react';
import { ImagePlus, ZoomIn } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { localizeText } from '@/i18n/localizeText';

interface ReceitaFotoProps {
  nome: string;
  src: string | null;
  onEdit: () => void;
}

const frame = 'recipe-photo group relative overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

export function ReceitaFoto({ nome, src, onEdit }: ReceitaFotoProps) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    const action = failed ? localizeText('Trocar foto') : localizeText('Adicionar foto');
    return (
      <button type="button" onClick={onEdit} aria-label={`${action} de ${nome}`}
        title={failed ? localizeText('Foto indisponível') : undefined}
        className={`${frame} flex flex-col items-center justify-center gap-1.5 border border-dashed border-primary/30 bg-primary/[0.045] p-1.5 text-primary transition-colors hover:border-primary hover:bg-primary/10`}>
        <ImagePlus className="h-6 w-6 sm:h-8 sm:w-8" strokeWidth={1.6} aria-hidden="true" />
        <span className="text-xs font-medium text-secondary dark:text-foreground">{action}</span>
      </button>
    );
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={`${frame} cursor-zoom-in bg-muted`} aria-label={`${localizeText('Ampliar foto de')} ${nome}`}>
          <img src={src} alt={nome} width={208} height={208} loading="lazy" decoding="async" referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105" />
          <span className="absolute bottom-2 right-2 rounded-full bg-black/50 p-1.5 text-white transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-w-2xl gap-4 bg-card">
        <DialogTitle className="min-w-0 break-words pr-10 leading-snug">{nome}</DialogTitle>
        <img src={src} alt={nome} referrerPolicy="no-referrer" className="mx-auto max-h-[75dvh] rounded-xl object-contain" />
      </DialogContent>
    </Dialog>
  );
}
