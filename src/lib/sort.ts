import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { calm } from './device.ts';

const SETTLE = 200;
/** How close to the edge of the screen the page starts to scroll. */
const EDGE = 96;

type Drag = { key: string; el: HTMLElement; all: HTMLElement[]; tops: number[]; from: number; to: number; y: number; grab: number; /** The furthest the page scrolls, because the held one makes it longer near its end. */ end: number; frame: number };

/**
 * Moves the children of a list that have a `data-key` up and down by a handle.
 * While one is held the page can fold them (`held` says which), so they are measured after that.
 * Only transforms change until it is let go. The new order is then told once.
 */
export function useSort(list: RefObject<HTMLElement | null>, place: (key: string, to: number) => void) {
  const [held, setHeld] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);

  const movable = () => [...list.current!.querySelectorAll<HTMLElement>(':scope > [data-key]')];
  const topOf = () => list.current!.getBoundingClientRect().top;

  function lift(key: string, y: number, grab: number) {
    flushSync(() => setHeld(key));
    const all = movable();
    const from = all.findIndex((el) => el.dataset.key === key);
    // Folding the others moved it away from the finger.
    const off = () => all[from]!.getBoundingClientRect().top - (y - grab);
    const longest = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollBy(0, off());
    // The folded day can be too short to scroll that far, so the list gets room above or below until it is let go.
    const missing = off();
    if (missing > 1) list.current!.style.paddingBottom = `${missing + window.innerHeight}px`;
    if (missing < -1) list.current!.style.paddingTop = `${-missing}px`;
    window.scrollBy(0, off());
    const top = topOf();
    drag.current = { key, el: all[from]!, all, tops: all.map((el) => el.getBoundingClientRect().top - top), from, to: from, y, grab, end: Math.max(longest, window.scrollY), frame: 0 };
    follow();
  }
  /** Runs for every frame while it is held, because the page can scroll under a finger that rests. */
  function follow() {
    const d = drag.current;
    if (!d) return;
    const room = Math.min(d.y - EDGE, 0) + Math.max(d.y - (window.innerHeight - EDGE), 0);
    if (room) window.scrollBy(0, Math.max(-14, Math.min(14, room / 5, Math.max(0, d.end - window.scrollY))));
    const at = d.y - d.grab - topOf();
    d.el.style.transform = `translateY(${at - d.tops[d.from]!}px)`;
    const to = d.tops.reduce((near, top, i) => (Math.abs(top - at) < Math.abs(d.tops[near]! - at) ? i : near), 0);
    if (to !== d.to) {
      d.to = to;
      d.all.forEach((el, i) => {
        if (i === d.from) return;
        const next = i > d.from && i <= to ? i - 1 : i < d.from && i >= to ? i + 1 : i;
        el.style.transform = next === i ? '' : `translateY(${d.tops[next]! - d.tops[i]!}px)`;
      });
    }
    d.frame = requestAnimationFrame(follow);
  }
  function drop(to: number) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);
    const settle = calm() ? 0 : SETTLE;
    d.el.style.transition = `transform ${settle}ms var(--ease)`;
    d.el.style.transform = `translateY(${d.tops[to]! - d.tops[d.from]!}px)`;
    const finish = () => {
      stop.current = () => {};
      const before = d.el.getBoundingClientRect().top;
      flushSync(() => {
        setHeld(null);
        if (to !== d.from) place(d.key, to);
      });
      for (const el of d.all) el.style.transform = el.style.transition = '';
      if (list.current) list.current.style.padding = '';
      // The others open again, and it stays where it was dropped.
      window.scrollBy(0, d.el.getBoundingClientRect().top - before);
    };
    const timer = setTimeout(finish, settle);
    stop.current = () => clearTimeout(timer);
  }

  const handle = (key: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || !e.isPrimary || held) return;
      const el: HTMLElement = e.currentTarget;
      const start = e.clientY;
      const grab = start - el.closest('[data-key]')!.getBoundingClientRect().top;
      const over = new AbortController();
      const end = (cancelled: boolean) => {
        over.abort();
        const d = drag.current;
        if (d) drop(cancelled ? d.from : d.to);
      };
      el.setPointerCapture(e.pointerId);
      stop.current = () => { over.abort(); if (drag.current) cancelAnimationFrame(drag.current.frame); drag.current = null; };
      const { signal } = over;
      el.addEventListener('pointermove', (m) => {
        if (drag.current) drag.current.y = m.clientY;
        // A tap on the handle isn't a move.
        else if (Math.abs(m.clientY - start) > 4) lift(key, m.clientY, grab);
      }, { signal });
      el.addEventListener('pointerup', () => end(false), { signal });
      el.addEventListener('pointercancel', () => end(true), { signal });
      window.addEventListener('keydown', (k) => { if (k.key === 'Escape') end(true); }, { signal });
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!by || held) return;
      e.preventDefault();
      const el = e.currentTarget;
      const to = movable().findIndex((x) => x.dataset.key === key) + by;
      if (to < 0 || to >= movable().length) return;
      flushSync(() => place(key, to));
      el.focus({ preventScroll: true });
      el.closest('[data-key]')!.scrollIntoView({ block: 'nearest' });
    },
  });
  return { held, handle };
}
