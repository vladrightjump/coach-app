import { useState, type FormEvent } from 'react';
import { explain } from '../lib/errors.ts';
import { changedTo, useProgramActions } from '../lib/programHooks.ts';
import { weeksIn, type FullProgram } from '../lib/programs.ts';
import type { Loose } from '../lib/spread.ts';
import { many, newId } from '../lib/workout.ts';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, startsHere, useClose } from '../ui/Sheet.tsx';
import { useMember } from './Shell.tsx';

/** As many weeks as fit in a year. */
const MOST_WEEKS = 52;
export type About = Pick<FullProgram, 'name' | 'level' | 'length' | 'days_a_week' | 'minutes'>;
export const NEW: About = { name: '', level: '', length: 28, days_a_week: null, minutes: null };

type Props = {
  title: string;
  button: string;
  start: About;
  /** What is in it. Its last day decides how short the program can be. */
  parts: Loose[];
  /** The program to change, and which copy of it. Left out for a new one. */
  id?: string;
  edits?: number;
  onSaved: (id: string) => void;
  onClose: () => void;
};
/** What a program is: its name, who it is for, and how much of it there is. */
export function ProgramForm({ title, onClose, ...props }: Props) {
  return <Sheet label={title} onClose={onClose}><SheetHead title={title} /><Form {...props} /></Sheet>;
}
function Form({ button, start, parts, id: old, edits = 0, onSaved }: Omit<Props, 'title' | 'onClose'>) {
  const me = useMember();
  const close = useClose();
  const { make, change } = useProgramActions(me.workspaceId);
  const [about, setAbout] = useState(start);
  const [id] = useState(old ?? newId);
  const [seen, setSeen] = useState(edits);
  const set = (patch: Partial<About>) => setAbout({ ...about, ...patch });
  const saving = old ? change : make;
  const after = parts.filter((p) => p.offset >= about.length).length;
  async function submit(e: FormEvent) {
    e.preventDefault();
    const next = { ...about, name: about.name.trim(), level: about.level.trim() };
    try {
      await (old ? change.mutateAsync({ id, edits: seen, ...next }) : make.mutateAsync({ id, ...next, parts, tags: [], personal: false }));
    } catch (e) {
      const now = changedTo(e);
      if (now) setSeen(now.edits); // What is typed stays, and saving again puts it in place of theirs.
      return; // Said below.
    }
    close();
    onSaved(id);
  }
  return (
    <form onSubmit={(e) => void submit(e)}>
      <label className="field">Name<input ref={startsHere} className="in" value={about.name} onChange={(e) => set({ name: e.target.value })} required pattern=".*\S.*" maxLength={80} autoComplete="off" autoFocus={!old} /></label>
      <label className="field">Who it is for<input className="in" value={about.level} onChange={(e) => set({ level: e.target.value })} placeholder="Has lifted a year" maxLength={200} autoComplete="off" aria-describedby="level-hint" /></label>
      <p id="level-hint" className="muted detail">They read this before they start. You can leave it empty.</p>
      <div className="between"><b>Weeks</b><Stepper label="weeks" value={weeksIn(about.length)} onChange={(v) => set({ length: Math.round(v) * 7 })} step={1} min={1} max={MOST_WEEKS} /></div>
      <div className="between"><span><b>Days a week</b>{!about.days_a_week && <small className="muted detail effort">Not set</small>}</span><Stepper label="days a week" value={about.days_a_week ?? 0} onChange={(v) => set({ days_a_week: Math.round(v) || null })} step={1} min={0} max={7} /></div>
      <div className="between"><span><b>Minutes a day</b>{!about.minutes && <small className="muted detail effort">Not set</small>}</span><Stepper label="minutes a day" value={about.minutes ?? 0} onChange={(v) => set({ minutes: Math.round(v) || null })} step={5} min={0} max={600} /></div>
      {after > 0 && <p className="detail" role="status">{many(after, 'section')} {after > 1 ? 'come' : 'comes'} after the last day. Move or delete {after > 1 ? 'them' : 'it'} first, or keep more weeks.</p>}
      {saving.isError && <p className="alert detail" role="alert">{explain(saving.error)}</p>}
      <button className="btn wide tall" disabled={saving.isPending || after > 0}>{saving.isPending ? 'Saving' : button}</button>
    </form>
  );
}
