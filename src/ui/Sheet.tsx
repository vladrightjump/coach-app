import { createContext, use, useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { calm, isPhone } from '../lib/device.ts';
import { Icon } from './Icon.tsx';

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const CloseContext = createContext<() => void>(() => {});
/** Closes the sheet around this component, with its animation. */
export const useClose = () => use(CloseContext);

type Props = {
  label: string;
  onClose: () => void;
  className?: string;
  /** Holds typed text, so only the close button closes it, not a stray swipe or tap. */
  guard?: boolean;
  children: ReactNode;
};

/** Slides up from the bottom on phones, where a swipe down closes it. A centered dialog on desktop. */
export function Sheet({ label, onClose, className = '', guard = false, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ y: number; at: number; moved: number } | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  function close(from = 0) {
    const el = ref.current;
    if (!el || leaving.current) return;
    if (calm()) return el.close();
    leaving.current = true;
    const frames = isPhone()
      ? [{ transform: `translateY(${from}px)` }, { transform: 'translateY(100%)' }]
      : [{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }];
    el.classList.add('leaving');
    el.animate(frames, { duration: isPhone() ? 260 : 160, easing: 'ease-in', fill: 'forwards' }).finished.then(() => el.close(), () => el.close());
  }

  function down(e: PointerEvent<HTMLDialogElement>) {
    const target = e.target as Element;
    if (guard || !isPhone() || !target.closest('.grip, header') || target.closest('button, a')) return;
    drag.current = { y: e.clientY, at: e.timeStamp, moved: 0 };
    ref.current?.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!drag.current || !ref.current) return;
    drag.current.moved = Math.max(0, e.clientY - drag.current.y);
    ref.current.style.transform = `translateY(${drag.current.moved}px)`;
  }
  function up(e: PointerEvent) {
    const el = ref.current;
    if (!drag.current || !el) return;
    const { moved, at } = drag.current;
    drag.current = null;
    el.style.transform = '';
    if (e.type === 'pointerup' && (moved > 120 || (moved > 30 && moved / (e.timeStamp - at) > 0.5))) return close(moved);
    if (moved && !calm()) el.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 350, easing: EASE });
  }
  function outside(e: MouseEvent) {
    const el = ref.current;
    if (guard || !el || e.target !== el) return;
    const box = el.getBoundingClientRect();
    if (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) close();
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events -- Escape and the close button do the same
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={outside}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {!guard && <span className="grip" aria-hidden="true" />}
      <CloseContext value={() => close()}>{children}</CloseContext>
    </dialog>
  );
}

export function SheetHead({ title, children }: { title: string; children?: ReactNode }) {
  const close = useClose();
  return (
    <header>
      <h2>{title}</h2>
      <span className="tools">
        {children}
        <button type="button" className="ic" aria-label="Close" onClick={close}><Icon name="x" /></button>
      </span>
    </header>
  );
}

/** Gives the parts of a sheet a way to close when they stand in a page instead. */
export const CloseWith = CloseContext;
