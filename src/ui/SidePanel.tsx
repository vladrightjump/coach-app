import { useEffect, useRef, type ReactNode } from 'react';
import { usePhone } from '../lib/device.ts';
import { Segment } from './Segment.tsx';
import { Sheet, SheetHead } from './Sheet.tsx';
import { Icon } from './Icon.tsx';

type Props<T extends string> = {
  title: string;
  /** Left out when there is only one thing to show. */
  tabs?: { options: { value: T; name: string }[]; value: T; onChange: (value: T) => void };
  onClose: () => void;
  children: ReactNode;
};

/** Stands beside the content on a laptop, and is a sheet on a phone. Put it after the content in a `<div className="beside">`: the content narrows while the panel is there. */
export function SidePanel<T extends string>({ title, tabs, onClose, children }: Props<T>) {
  const phone = usePhone();
  const opener = useRef<Element | null>(null);
  useEffect(() => { opener.current = document.activeElement; }, []);
  const inside = <>{tabs && <Segment label={title} {...tabs} />}{children}</>;
  if (phone) return <Sheet label={title} className="side-sheet" onClose={onClose}><SheetHead title={title} /><div className="side-body">{inside}</div></Sheet>;
  return (
    <aside className="side-panel" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="ic" aria-label="Close" onClick={() => { onClose(); if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true }); }}><Icon name="x" /></button>
      </header>
      <div className="side-body">{inside}</div>
    </aside>
  );
}
