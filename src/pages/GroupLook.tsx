import { useEffect, useRef, useState, type FormEvent } from 'react';
import { explain } from '../lib/errors.ts';
import { COLORS, paint, useSaveLook } from '../lib/look.ts';
import type { Color } from '../lib/types.ts';
import { SettingRow } from '../ui/SettingRow.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import './look.css';
import { useMember } from './Shell.tsx';

/** The name and the icon that people of the group get on their home screen. */
export function GroupLook() {
  const me = useMember();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <h2 className="sub">On their phones</h2>
      <SettingRow name="Name and icon" value={me.workspace} onOpen={() => setOpen(true)} />
      {open && <Sheet label="Name and icon" onClose={() => setOpen(false)}><Look /></Sheet>}
    </div>
  );
}

function Look() {
  const me = useMember();
  const save = useSaveLook(me);
  const close = useClose();
  const toast = useToast();
  const [name, setName] = useState(me.workspace);
  const [color, setColor] = useState<Color>(me.look?.color ?? 'yellow');
  const icon = useRef<HTMLCanvasElement>(null);
  const called = name.trim();
  useEffect(() => { void paint(icon.current!, 192, called, color); }, [called, color]);
  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate({ name: called, color }, { onSuccess: () => { toast({ text: 'Saved. New people get this name and icon' }); close(); } });
  }
  return (
    <>
      <SheetHead title="Name and icon" />
      <form className="look" onSubmit={submit}>
        <div className="home-screen" aria-hidden="true"><canvas ref={icon} className="app-icon" /><span>{called}</span></div>
        <label className="field">Name<input className="in" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} pattern=".*\S.*" autoComplete="off" autoCapitalize="words" enterKeyHint="done" /><small>Phones cut a name after about 12 letters. Your invites use it too.</small></label>
        <fieldset className="colors">
          <legend>Color</legend>
          {COLORS.map((c) => <label key={c.id} style={{ background: `var(${c.card})` }}><input type="radio" name="color" value={c.id} aria-label={c.name} checked={c.id === color} onChange={() => setColor(c.id)} /></label>)}
        </fieldset>
        <p className="muted detail">People see this when they put the app on their home screen. Whoever already did may have to add it again.</p>
        {save.error && <p className="alert detail" role="alert">{explain(save.error)}</p>}
        <button className="btn wide tall" disabled={save.isPending}>{save.isPending ? 'Saving' : 'Save'}</button>
      </form>
    </>
  );
}
