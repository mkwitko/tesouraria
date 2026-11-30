import type { PresentationSnapshot as S } from '../../domain/types';
import { Slide } from './shared';

export default function Proximos({ s }: { s: S }) {
  return (
    <Slide title="Próximos passos">
      <p className="max-w-5xl whitespace-pre-line text-[clamp(1.2rem,2.4vw,3rem)] leading-relaxed text-slate-100">{s.notes.trim() || 'Sem observações para este mês.'}</p>
    </Slide>
  );
}
