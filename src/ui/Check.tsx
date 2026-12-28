import { Icon } from './Icon.tsx';

/** A box to tick. Give it a name, or leave it out when the button around it has one. */
export function Check({ on, label, onFlip }: { on: boolean; label: string; onFlip: () => void }) {
  return <button type="button" className="check" role="checkbox" aria-checked={on} aria-label={label} onClick={onFlip}><Icon name="check" size={16} /></button>;
}
