import type { PresentationSnapshot as S } from '../../domain/types';
import { Slide } from './shared';

export default function Proximos({ s }: { s: S }) {
  return (
    <Slide title="Próximos passos">
      <p className="max-w-5xl whitespace-pre-line text-[clamp(1.5rem,2.6vw,3.25rem)] font-medium leading-snug text-ink">{s.notes.trim() || 'Sem observações para este mês.'}</p>
    </Slide>
  );
}
