import { useId, useLayoutEffect, useRef, useState } from 'react';
import { addressOf, divide, linkTo, restyle, type Edit } from '../lib/rich.ts';
import './media.css';

const MOST = 4000;
type Props = { label: string; value: string; onChange: (text: string) => void; placeholder?: string; autoFocus?: boolean };
/** A box for a note or tips. The tools for the selected text stand over what is above it, only while someone writes, so nothing on the page moves. */
export function NoteBox({ label, value, onChange, placeholder, autoFocus = false }: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  /** The selection to put back once the new text is in the box. */
  const next = useRef<Edit | null>(null);
  /** What a link is being written for. */
  const [linking, setLinking] = useState<Edit | null>(null);
  const [full, setFull] = useState(false);
  useLayoutEffect(() => {
    if (!next.current || !box.current) return;
    box.current.focus();
    box.current.setSelectionRange(next.current.from, next.current.to);
    next.current = null;
  });
  const now = (): Edit => ({ text: value, from: box.current!.selectionStart, to: box.current!.selectionEnd });
  function put(edit: Edit) {
    const fits = edit.text.length <= MOST;
    setFull(!fits);
    if (!fits) return;
    next.current = edit;
    onChange(edit.text);
  }
  const tools = [
    { name: 'Bold', act: () => put(restyle(now(), 'bold')) },
    { name: 'Italic', act: () => put(restyle(now(), 'italic')) },
    { name: 'Link', act: () => setLinking(now()) },
    { name: 'Line', act: () => put(divide(now())) },
  ];
  return (
    <div className="note-write">
      <div className="note-tools" role="group" aria-label="Text style">
        {/* The box keeps its selection, and a phone its keyboard. */}
        {tools.map((t) => <button key={t.name} type="button" className="chip" aria-expanded={t.name === 'Link' ? linking !== null : undefined} onMouseDown={(e) => e.preventDefault()} onClick={t.act}>{t.name}</button>)}
      </div>
      {linking && <LinkRow onAdd={(href) => { put(linkTo(linking, href)); setLinking(null); }} onCancel={() => { next.current = linking; setLinking(null); }} />}
      <textarea ref={box} className="in" aria-label={label} value={value} autoFocus={autoFocus} maxLength={MOST} placeholder={placeholder} onChange={(e) => { setFull(false); setLinking(null); onChange(e.target.value); }} />
      {full && <p className="detail" role="alert">There is no room left. Make the text shorter first.</p>}
    </div>
  );
}
/** Asks where a link goes. It can stand in a form, so it isn't one. */
function LinkRow({ onAdd, onCancel }: { onAdd: (href: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  const id = useId();
  function add() {
    const href = addressOf(text);
    if (href) onAdd(href);
    else setWrong(true);
  }
  return (
    <div className="link-row">
      <div className="inline">
        <input className="in" type="url" inputMode="url" aria-label="Address of the link" placeholder="https://" autoComplete="off" autoFocus maxLength={2000} value={text} aria-invalid={wrong} aria-describedby={wrong ? id : undefined}
          onChange={(e) => { setText(e.target.value); setWrong(false); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
          }} />
        <button type="button" className="btn quiet" onClick={add}>Add the link</button>
      </div>
      {wrong && <p id={id} className="detail" role="alert">{ONLY_HTTPS}</p>}
    </div>
  );
}
export const ONLY_HTTPS = 'Copy the whole address of the page. It has to start with https.';
