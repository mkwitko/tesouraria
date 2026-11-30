import { Check, Loader2 } from 'lucide-react';
import type { Cashbox } from '../domain/types';
import { field } from './ui';

/** Troca manual de caixa; `status` mostra que a troca foi gravada. */
export function CashboxSelect({ boxes, value, manual, label, onChange, disabled, status }: { boxes: Cashbox[]; value?: string; manual?: boolean; label: string; onChange: (id: string) => void; disabled?: boolean; status?: 'saving' | 'saved' }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <select aria-label={label} disabled={disabled || status === 'saving'} className={`${field} w-36 py-1`} value={value ?? ''} onChange={e => onChange(e.target.value)}>
        {!value && <option value="" disabled>—</option>}
        {boxes.filter(b => b.active || b.id === value).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      {status === 'saving' && <Loader2 aria-label="Salvando" className="size-4 animate-spin text-muted motion-reduce:animate-none" />}
      {status === 'saved' && <span role="status" className="inline-flex items-center gap-0.5 text-xs font-medium text-ok"><Check aria-hidden className="size-3.5" />Salvo</span>}
      {manual && status !== 'saved' && <span title="Caixa definida manualmente" className="rounded bg-accent-soft px-1.5 text-xs font-medium text-accent-strong">manual</span>}
    </span>
  );
}
