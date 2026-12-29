import './segment.css';

type Props<T> = { label: string; options: { value: T; name: string; /** How many need a look there. */ number?: number }[]; value: T; onChange: (value: T) => void };

/** Two or three choices with a thumb that slides to the chosen one. */
export function Segment<T extends string | number>({ label, options, value, onChange }: Props<T>) {
  const at = options.findIndex((o) => o.value === value);
  return (
    <div className="segment" role="group" aria-label={label} style={{ '--at': at, '--n': options.length } as React.CSSProperties}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.number ? <span className="segment-count">{o.name}<span className="number" aria-hidden="true">{o.number}</span><span className="hide">, {o.number} {o.number === 1 ? 'needs' : 'need'} you</span></span> : o.name}</button>)}
    </div>
  );
}

export function Toggle({ label, detail, checked, onChange, disabled }: { label: string; detail?: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <label className="between toggle">
      <span>{label}{detail && <small className="muted">{detail}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
