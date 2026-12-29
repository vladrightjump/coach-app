import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Icon } from './Icon.tsx';

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly T[];
  /** The full name of each option in the menu. The field itself shows the short one. */
  names: Record<T, string>;
  /** What the field shows, when the option itself is not readable. */
  shown?: string;
  /** A few words under each name. */
  hints?: Record<T, string>;
  onPick: (value: T) => void;
};
const STEPS: Record<string, (at: number, last: number) => number> = { ArrowDown: (at, last) => Math.min(last, at + 1), ArrowUp: (at) => Math.max(0, at - 1), Home: () => 0, End: (_, last) => last };

/** A short menu under its field. The browser's own one lands in odd places and sizes on some screens. */
export function Pick<T extends string>({ label, value, options, names, shown, hints, onPick }: Props<T>) {
  const id = useId();
  const [open, setOpen] = useState<{ to: 'down' | 'up'; /** How tall it can be. A longer list scrolls. */ room: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const chosen = open && list.current?.querySelector<HTMLElement>("[aria-selected='true']");
    if (!chosen) return;
    chosen.focus({ preventScroll: true });
    list.current!.scrollTop = chosen.offsetTop - list.current!.clientHeight / 2;
  }, [open]);

  function toggle() {
    if (open) return setOpen(null);
    // Room for the menu, above the bar at the bottom of a phone.
    const at = button.current!.getBoundingClientRect();
    const below = window.innerHeight - at.bottom - 96;
    const up = below < options.length * (hints ? 58 : 44) + 20 && at.top > below;
    setOpen({ to: up ? 'up' : 'down', room: (up ? at.top : below + 88) - 14 });
  }
  function close() {
    setOpen(null);
    button.current?.focus({ preventScroll: true });
  }
  function choose(next: T) {
    onPick(next);
    close();
  }
  function onKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    const all = [...list.current!.children] as HTMLElement[];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const step = STEPS[e.key];
    if (step) all[step(at, all.length - 1)]!.focus();
    else if (e.key === 'Enter' || e.key === ' ') choose(options[at]!);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  return (
    // Pressing the menu or its button must not take the focus away first, because losing it closes the menu.
    <div className="pick" onMouseDown={(e) => { if (open) e.preventDefault(); }} onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget)) setOpen(null); }}>
      <button ref={button} type="button" aria-label={`${label}: ${names[value]}`} aria-haspopup="listbox" aria-expanded={Boolean(open)} aria-controls={open ? id : undefined} onClick={toggle}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); toggle(); } }}>
        {shown ?? value}<Icon name="down" size={16} />
      </button>
      {open && (
        <ul ref={list} id={id} role="listbox" aria-label={label} data-to={open.to} style={{ '--room': `${open.room}px` } as CSSProperties} onKeyDown={onKeyDown}>
          {options.map((o) => <li key={o} role="option" tabIndex={-1} aria-selected={o === value} onClick={() => choose(o)}><span>{names[o]}{hints && <small>{hints[o]}</small>}</span>{o === value && <Icon name="check" size={18} />}</li>)}
        </ul>
      )}
    </div>
  );
}
