import { Icon } from './Icon.tsx';

type Props = { /** For a screen reader. */ label: string; /** What can be typed. */ hint?: string; value: string; onChange: (text: string) => void; autoFocus?: boolean };
/** The one field that finds something in a list. */
export const SearchField = ({ label, hint = label, value, onChange, autoFocus = false }: Props) => (
  <div className="search-field">
    <Icon name="search" size={20} />
    {/* A dialog looks for the attribute when it opens. */}
    <input ref={(el) => { if (autoFocus) el?.setAttribute('autofocus', ''); }} type="search" className="in" aria-label={label} placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} />
  </div>
);
