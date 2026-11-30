import type { Cashbox } from '../domain/types';
import { field } from './ui';

export function CashboxSelect({ boxes, value, manual, label, onChange, disabled }: { boxes: Cashbox[]; value?: string; manual?: boolean; label: string; onChange: (id: string) => void; disabled?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <select aria-label={label} disabled={disabled} className={`${field} w-auto py-1`} value={value ?? ''} onChange={e => onChange(e.target.value)}>
        {!value && <option value="" disabled>—</option>}
        {boxes.filter(b => b.active || b.id === value).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      {manual && <span title="Caixa definida manualmente" className="rounded bg-accent-soft px-1.5 text-xs font-medium text-accent-strong">manual</span>}
    </span>
  );
}
