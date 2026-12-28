import { Link, useNavigate, useRouter, useRouterState, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';

/** What a coach writes once and uses again. A new part needs a line here and a route. */
const PARTS = [
  { to: '/exercises', name: 'Exercises' },
  { to: '/templates', name: 'Templates' },
  { to: '/programs', name: 'Programs' },
  { to: '/benchmarks', name: 'Benchmarks' },
  { to: '/media', name: 'Media' },
] as const;
type Address = (typeof PARTS)[number]['to'];
export const inLibrary = (path: string) => PARTS.some((p) => path === p.to || path.startsWith(`${p.to}/`));

/** The title every part shares, its main button, and the row that switches between the parts. */
export function LibraryHead({ action, children }: { action?: ReactNode; /** Stands beside the row on a laptop and under it on a phone. */ children?: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const row = useRef<HTMLElement>(null);
  // On a phone the row scrolls, and the part that is open can be past its edge.
  useEffect(() => {
    const here = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (here) row.current!.scrollLeft = here.offsetLeft + here.offsetWidth - row.current!.clientWidth + 4;
  }, [path]);
  return (
    <>
      <div className="head"><h1>Library</h1>{action}</div>
      <div className="library-bar">
        <nav ref={row} className="library-parts" aria-label="Library">
          {PARTS.map((p) => <Link key={p.to} to={p.to} activeOptions={{ includeSearch: false }} aria-current={p.to === path ? 'page' : undefined}>{p.name}</Link>)}
        </nav>
        {children}
      </div>
    </>
  );
}

/** What is open is in the address, so the back button closes it. */
export function useOpened(to: Address) {
  const { open } = useSearch({ strict: false });
  const navigate = useNavigate();
  const { history } = useRouter();
  const pushed = useRef(false);
  /** Adds one step to the history, however many are opened after it. */
  const show = (id: string) => {
    if (id === open) return;
    void navigate({ to, search: { open: id }, replace: Boolean(open), resetScroll: false });
    pushed.current ||= !open;
  };
  const hide = () => {
    if (pushed.current) history.back();
    else void navigate({ to, search: {}, replace: true, resetScroll: false });
    pushed.current = false;
  };
  useEffect(() => {
    if (!open) pushed.current = false; // Closed with the back button.
  }, [open]);
  return { open, show, hide };
}
