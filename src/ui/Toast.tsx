import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

type Note = { text: string; undo?: () => void };
const Context = createContext<(note: Note) => void>(() => {});
export const useToast = () => use(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const show = useCallback((n: Note) => setNote(n), []);
  useEffect(() => {
    if (!note) return;
    // A popover shows above an open sheet. Opening it again moves it to the top.
    const el = box.current;
    el?.hidePopover();
    el?.showPopover();
    const t = setTimeout(() => setNote(null), note.undo ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [note]);
  return (
    <Context value={show}>
      {children}
      <div role="status">
        {note && (
          <div className="toast" popover="manual" ref={box}>
            {note.text}
            {note.undo && <button type="button" onClick={() => { note.undo?.(); setNote(null); }}>Undo</button>}
          </div>
        )}
      </div>
    </Context>
  );
}
