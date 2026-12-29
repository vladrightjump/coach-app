import { createContext, use, useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { calm, isPhone } from '../lib/device.ts';
import { Icon } from './Icon.tsx';

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const CloseContext = createContext<() => void>(() => {});
/** Closes the sheet around this component, with its animation. */
export const useClose = () => use(CloseContext);

const inset = (card: DOMRect, el: Element) => {
  const box = el.getBoundingClientRect();
  const px = (n: number) => `${Math.max(0, n)}px`;
  return `inset(${px(card.top - box.top)} ${px(box.right - card.right)} ${px(box.bottom - card.bottom)} ${px(card.left - box.left)} round 24px)`;
};

type Props = {
  label: string;
  onClose: () => void;
  className?: string;
  /** Only the close button closes it, not a stray swipe or tap. Without a word it is so once text was typed, and `false` is for sheets that keep every letter. */
  guard?: boolean | 'typed';
  /** The card it grows out of, and goes back into. */
  from?: () => DOMRect | undefined;
  children: ReactNode;
};

/** A box for words. A search can be typed again, and a number that was logged stays in its box. */
const WORDS = 'textarea, input:is(:not([type]), [type="text"], [type="url"]):not([inputmode="numeric"], [inputmode="decimal"])';

/** What was tapped last. Safari gives a button no focus for a tap, so a sheet has to know where it came from. */
let tapped: HTMLElement | null = null;
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { tapped = (e.target as Element).closest<HTMLElement>('button, a'); }, { capture: true });

/** Slides up from the bottom on phones, where a swipe down closes it. A centered dialog on desktop. */
export function Sheet({ label, onClose, className = '', guard = 'typed', from, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ y: number; at: number; moved: number } | null>(null);
  const leaving = useRef(false);
  const typed = useRef(new Set<HTMLInputElement | HTMLTextAreaElement>());
  const holds = () => (guard === 'typed' ? [...typed.current].some((box) => box.isConnected && box.value.trim() !== '') : guard);

  useEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    // The browser gives the focus back to what has it now.
    if (document.activeElement === document.body || document.activeElement instanceof HTMLDialogElement) tapped?.focus({ preventScroll: true });
    el.showModal();
    const card = isPhone() && !calm() ? from?.() : undefined;
    if (!card) return;
    el.style.animation = 'none'; // Instead of rising from the bottom.
    el.animate([{ clipPath: inset(card, el) }, { clipPath: 'inset(0 round 28px 28px 0 0)' }], { duration: 620, easing: EASE });
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- it opens once
  }, []);

  function close(dragged = 0) {
    const el = ref.current;
    if (!el || leaving.current) return;
    if (calm()) return el.close();
    leaving.current = true;
    const card = isPhone() && !dragged ? from?.() : undefined;
    const frames = card
      ? [{ clipPath: 'inset(0 round 28px 28px 0 0)' }, { clipPath: inset(card, el) }]
      : isPhone()
      ? [{ transform: `translateY(${dragged}px)` }, { transform: 'translateY(100%)' }]
      : [{ opacity: 1 }, { opacity: 0, transform: 'scale(0.96)' }];
    el.classList.add('leaving');
    el.animate(frames, { duration: card ? 340 : isPhone() ? 260 : 150, easing: EASE, fill: 'forwards' }).finished.then(() => el.close(), () => el.close());
  }

  function down(e: PointerEvent<HTMLDialogElement>) {
    const target = e.target as Element;
    if (guard === true || !isPhone() || !target.closest('.grip, header') || target.closest('button, a') || target.closest('dialog') !== e.currentTarget) return;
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
    if (e.type === 'pointerup' && !holds() && (moved > 120 || (moved > 30 && moved / (e.timeStamp - at) > 0.5))) return close(moved);
    if (moved && !calm()) el.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 350, easing: EASE });
  }
  function outside(e: MouseEvent) {
    const el = ref.current;
    if (!el || e.target !== el || holds()) return;
    const box = el.getBoundingClientRect();
    if (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) close();
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events -- Escape and the close button do the same
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      // A sheet can stand in another one, and React tells both when the inner one closes.
      onClose={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); close(); }}
      onClick={outside}
      onInput={(e) => { const box = e.target as Element; if (box.matches(WORDS)) typed.current.add(box as HTMLInputElement); }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {guard !== true && <span className="grip" aria-hidden="true" />}
      <CloseContext value={() => close()}>{children}</CloseContext>
    </dialog>
  );
}

/** The field a sheet starts in, as a ref. React's own `autoFocus` comes before the sheet is open, and then the close button gets the keys. */
export const startsHere = (el: HTMLElement | null) => el?.setAttribute('autofocus', '');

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
