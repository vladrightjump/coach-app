import { createContext, use, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './Icon.tsx';
import { Sheet, SheetHead, useClose } from './Sheet.tsx';

type Pages = { open: (page: string) => void; back: () => void };
const PagesContext = createContext<Pages>({ open: () => {}, back: () => {} });
/** Opens a page of the sheet around this component, or goes back to the first one. */
export const usePages = () => use(PagesContext);

type Props = Omit<ComponentProps<typeof Sheet>, 'label'> & {
  title: string;
  /** What a screen reader calls the sheet, when the title alone says too little. */
  label?: string;
  /** The pages behind the first one, by the name a `SettingRow` opens. */
  pages: Record<string, { title: string; content: ReactNode }>;
  /** The page it opens on. Back goes to the first one from there. */
  start?: string;
};

/** A sheet whose first page has lines that open other pages. Back and Escape return to the line. */
export function PagedSheet({ title, label = title, pages, start, children, ...sheet }: Props) {
  const [at, setAt] = useState<string | null>(start ?? null);
  const first = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const [returned, setReturned] = useState(false);
  const back = () => { setAt(null); setReturned(true); };
  const page = at === null ? undefined : pages[at];
  const shown = page ? at : null;

  useEffect(() => {
    const from = last.current;
    if (from === shown) return;
    last.current = shown;
    const dialog = first.current!.closest('dialog')!;
    if (shown === null) return first.current!.querySelector<HTMLElement>(`[data-page="${CSS.escape(from!)}"]`)?.focus();
    dialog.scrollTop = 0;
    dialog.querySelector<HTMLElement>('.page-head h2')!.focus();
  }, [shown]);
  useEffect(() => {
    if (shown === null) return;
    // The back gesture of a phone arrives here before the sheet hears it and closes.
    const dialog = first.current!.closest('dialog')!;
    const cancel = (e: Event) => {
      if (e.target !== dialog) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      back();
    };
    dialog.addEventListener('cancel', cancel, { capture: true });
    return () => dialog.removeEventListener('cancel', cancel, { capture: true });
  }, [shown]);

  /** A browser may close a sheet on the second Escape in a row without asking, so the key is caught too. A menu in the page takes its own Escape first. */
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || shown === null || (e.target as Element).closest('dialog') !== first.current!.closest('dialog')) return;
    e.preventDefault();
    back();
  }
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only listens for Escape from inside the sheet
    <div className="paged" onKeyDown={onKeyDown}>
      <Sheet label={label} {...sheet}>
        <PagesContext value={{ open: setAt, back }}>
          {page ? <PageHead title={page.title} back={back} /> : <SheetHead title={title} />}
          {/* The first page stays, so what is typed in it is still there after Back. */}
          <div ref={first} className="page" data-back={returned} hidden={Boolean(page)}>{children}</div>
          {page && <div key={at} className="page" data-in>{page.content}</div>}
        </PagesContext>
      </Sheet>
    </div>
  );
}

function PageHead({ title, back }: { title: string; back: () => void }) {
  const close = useClose();
  return (
    <header className="page-head">
      <button type="button" className="ic" aria-label="Back" onClick={back}><Icon name="left" /></button>
      <h2 tabIndex={-1}>{title}</h2>
      <button type="button" className="ic" aria-label="Close" onClick={close}><Icon name="x" /></button>
    </header>
  );
}

/** Ends a page that has nothing of its own to save. */
export const PageDone = () => <button type="button" className="btn wide" onClick={usePages().back}>Done</button>;
