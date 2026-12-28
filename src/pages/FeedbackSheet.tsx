import { useState } from 'react';
import { useLog } from '../lib/training.ts';
import { ENERGY, FEEL, type Feedback } from '../lib/workout.ts';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';

const PAINS = ['', 'Knee', 'Back', 'Shoulder', 'Somewhere else'];
type Props = { day: string; ws: string; userId: string; sent: Feedback | undefined; /** Who reads it, or null for the coach's own training. */ coach: string | null; onClose: () => void };

export function FeedbackSheet(props: Props) {
  return <Sheet label="How did it go?" onClose={props.onClose} guard><Content {...props} /></Sheet>;
}

function Content({ day, ws, userId, sent, coach }: Props) {
  const [feel, setFeel] = useState(sent?.feel ?? 3);
  const [energy, setEnergy] = useState(sent?.energy ?? 3);
  const [pain, setPain] = useState(sent?.pain ?? '');
  const [note, setNote] = useState(sent?.note ?? '');
  const log = useLog(userId);
  const close = useClose();
  return (
    <>
      <SheetHead title="How did it go?" />
      <form onSubmit={(e) => {
        e.preventDefault();
        log({ table: 'feedback', kind: 'save', row: { workspace_id: ws, user_id: userId, day, feel, energy, pain, note: note.trim(), sent_at: new Date().toISOString() } });
        close();
      }}>
        <Scale label="How it felt" words={FEEL} value={feel} onChange={setFeel} tint="engine" />
        <Scale label="Energy" words={ENERGY} value={energy} onChange={setEnergy} tint="strength" />
        <fieldset className="plain"><legend>Any pain?</legend>
          <div className="wrap">{PAINS.map((p) => <button key={p} type="button" className="chip" aria-pressed={pain === p} onClick={() => setPain(p)}>{p || 'None'}</button>)}</div>
        </fieldset>
        <label className="field">{coach ? `Note for ${coach}` : 'Note'}<textarea className="in" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={coach ? `Anything ${coach} should know` : 'Anything worth keeping'} style={{ minHeight: 88 }} /></label>
        <button className="btn wide tall pinned">{coach ? `Send ${sent ? 'again ' : ''}to ${coach}` : 'Save'}</button>
      </form>
    </>
  );
}

function Scale({ label, words, value, onChange, tint }: { label: string; words: string[]; value: number; onChange: (v: number) => void; tint: string }) {
  return (
    <label className="scale">
      <span className="between"><span>{label}</span><b>{words[value - 1]}</b></span>
      <span className="track">
        <span className={tint} style={{ width: `${value * 20}%` }} />
        <input type="range" min={1} max={5} step={1} value={value} aria-valuetext={words[value - 1]} onChange={(e) => onChange(Number(e.target.value))} />
      </span>
    </label>
  );
}
