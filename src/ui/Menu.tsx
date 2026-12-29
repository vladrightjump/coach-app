import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePhone } from '../lib/device.ts';
import { Icon, type IconName } from './Icon.tsx';
import { CloseWith, Sheet, useClose } from './Sheet.tsx';

type Line = { name: string; icon: IconName; /** A few words under the name, such as what is set now. */ detail?: string; /** A thin line above it. */ divider?: boolean };
/** A line that does something and closes the menu, or a switch that leaves it open. */
export type MenuItem = Line & ({ onPick: () => void } | { on: boolean; onSwitch: (on: boolean) => void });

type Props = {
  /** The name of the button, and of the menu. */
  name: string;
  icon: IconName;
  /** The button shows only its icon. */
  small?: boolean;
  /** Can't be opened yet. It keeps the focus. */
  disabled?: boolean;
  items: readonly MenuItem[];
  /** Stands above the lines on a phone, where the menu is a sheet. */
  top?: ReactNode;
};

/** Where a key moves in a menu of `last + 1` lines. The same keys as in `Pick`. */
export function stepTo(key: string, at: number, last: number) {
  if (key === 'ArrowDown') return Math.min(last, at + 1);
  if (key === 'ArrowUp') return Math.max(0, at - 1);
  if (key === 'Home') return 0;
  return key === 'End' ? last : null;
}

/** A button with a short menu under it. On a phone the menu is a sheet. */
export function Menu({ name, icon, small = false, disabled = false, items, top }: Props) {
  const phone = usePhone();
  const id = useId();
  const [open, setOpen] = useState<{ to: 'down' | 'up'; side: 'left' | 'right' } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const chosen = useRef<(() => void) | null>(null);
  useEffect(() => { if (open) list.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); }, [open]);

  function toggle() {
    if (disabled) return;
    if (open) return setOpen(null);
    const at = button.current!.getBoundingClientRect();
    const below = window.innerHeight - at.bottom;
    setOpen({ to: below < items.length * 54 + 40 && at.top > below ? 'up' : 'down', side: at.left > window.innerWidth / 2 ? 'right' : 'left' });
  }
  /** What was chosen runs after the menu is gone, so a sheet it opens gives the focus back to the button. */
  function closed() {
    setOpen(null);
    button.current?.focus({ preventScroll: true });
    const act = chosen.current;
    chosen.current = null;
    act?.();
  }
  const lines = <Lines ref={list} id={id} name={name} items={items} choose={(act) => { chosen.current = act; }} />;
  return (
    // Pressing the menu or its button must not take the focus away first, because losing it closes the menu.
    <div className="menu" onMouseDown={(e) => { if (open && !phone) e.preventDefault(); }} onBlur={(e) => { if (open && !phone && !e.currentTarget.contains(e.relatedTarget)) setOpen(null); }}>
      <button ref={button} type="button" className="menu-button" data-small={small} aria-label={small ? name : undefined} aria-disabled={disabled} aria-haspopup="menu" aria-expanded={Boolean(open)} aria-controls={open ? id : undefined} onClick={toggle}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); toggle(); } }}>
        <Icon name={icon} size={20} />{!small && name}
      </button>
      {open && (phone
        ? <Sheet label={name} className="menu-sheet" onClose={closed}><HiddenClose />{top}{lines}</Sheet>
        : <CloseWith value={closed}><div className="menu-box" data-to={open.to} data-side={open.side}>{lines}</div></CloseWith>)}
    </div>
  );
}

/** A screen reader needs a way out of the sheet that isn't a swipe. */
function HiddenClose() {
  const close = useClose();
  return <button type="button" className="hide" tabIndex={-1} onClick={close}>Close</button>;
}

type LinesProps = { ref: React.Ref<HTMLDivElement>; id: string; name: string; items: readonly MenuItem[]; choose: (act: () => void) => void };
function Lines({ ref, id, name, items, choose }: LinesProps) {
  const close = useClose();
  const phone = usePhone();
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const all = [...e.currentTarget.querySelectorAll('button')];
    const next = stepTo(e.key, all.indexOf(document.activeElement as HTMLButtonElement), all.length - 1);
    if (next !== null) all[next]!.focus();
    else if (e.key === 'Escape' && !phone) close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  return (
    <div ref={ref} id={id} role="menu" aria-label={name} tabIndex={-1} onKeyDown={onKeyDown}>
      {items.map((item, i) => {
        const words = <><Icon name={item.icon} size={20} /><span>{item.name}{item.detail && <small> {item.detail}</small>}</span></>;
        const shared = { type: 'button', tabIndex: phone && !i ? 0 : -1, 'data-divider': item.divider } as const;
        return 'onSwitch' in item
          ? <button key={item.name} {...shared} role="menuitemcheckbox" aria-checked={item.on} onClick={() => item.onSwitch(!item.on)}>{words}<i className="menu-switch" aria-hidden="true" /></button>
          : <button key={item.name} {...shared} role="menuitem" onClick={() => { choose(item.onPick); close(); }}>{words}</button>;
      })}
    </div>
  );
}
