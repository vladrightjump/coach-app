import { KINDS, type Kind } from '../lib/types.ts';
import { Icon } from './Icon.tsx';

export function KindPicker({ start, onChange }: { start: Kind; onChange?: (kind: Kind) => void }) {
  return (
    <fieldset className="kinds">
      <legend>Kind</legend>
      {KINDS.map((k) => (
        <label key={k.id} className={k.id}>
          <input type="radio" name="kind" value={k.id} defaultChecked={k.id === start} onChange={() => onChange?.(k.id)} />
          {k.name}
          <Icon name="check" size={18} />
        </label>
      ))}
    </fieldset>
  );
}
