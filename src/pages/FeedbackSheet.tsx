import { useState } from 'react';
import { explain } from '../lib/errors.ts';
import { useSendWithMedia } from '../lib/mediaHooks.ts';
import { useLog, useParts, useRows } from '../lib/training.ts';
import { ENERGY, FEEL, titleOf, type Feedback } from '../lib/workout.ts';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { PickedFile, PickFile, usePicked } from './SentMedia.tsx';
import { useMember } from './Shell.tsx';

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
  const toast = useToast();
  const me = useMember();
  const { mutateAsync: sendWith } = useSendWithMedia(me);
  const { picked, why, pick, clear } = usePicked();
  // It goes with the result of a section, or with the whole day. Only what they logged has a result.
  const logged = useRows('part_logs', userId, ws, { user: userId, from: day, to: day }).data;
  const done = (useParts(ws, day, day).data ?? []).filter((p) => logged?.some((l) => l.part_id === p.id));
  const [chosen, setChosen] = useState<string | null>(null);
  const about = chosen ?? (done.length === 1 ? done[0]!.id : '');
  return (
    <>
      <SheetHead title="How did it go?" />
      <form onSubmit={(e) => {
        e.preventDefault();
        log({ table: 'feedback', kind: 'save', row: { workspace_id: ws, user_id: userId, day, feel, energy, pain, note: note.trim(), sent_at: new Date().toISOString() } });
        // The words of the day are already on their way. The file goes as a message of its own.
        if (picked) sendWith({ clientId: userId, body: '', partId: about || null, file: picked.file }).then(() => toast({ text: `${coach} gets the ${picked.kind} in your talk` }), (error: unknown) => toast({ text: explain(error) }));
        close();
      }}>
        <Scale label="How it felt" words={FEEL} value={feel} onChange={setFeel} tint="engine" />
        <Scale label="Energy" words={ENERGY} value={energy} onChange={setEnergy} tint="strength" />
        <fieldset className="plain"><legend>Any pain?</legend>
          <div className="wrap">{PAINS.map((p) => <button key={p} type="button" className="chip" aria-pressed={pain === p} onClick={() => setPain(p)}>{p || 'None'}</button>)}</div>
        </fieldset>
        <label className="field">{coach ? `Note for ${coach}` : 'Note'}<textarea className="in" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={coach ? `Anything ${coach} should know` : 'Anything worth keeping'} style={{ minHeight: 88 }} /></label>
        {coach && (picked ? <PickedFile picked={picked} onDrop={clear} /> : <PickFile onPick={pick} words="Picture or video" />)}
        {why && <p className="alert detail" role="alert">{why}</p>}
        {picked && done.length > 0 && (
          <fieldset className="plain"><legend>What does it show?</legend>
            <div className="wrap">{[...done.map((p) => [p.id, titleOf(p)]), ['', 'The whole day']].map(([id, name]) => <button key={id} type="button" className="chip" aria-pressed={about === id} onClick={() => setChosen(id!)}>{name}</button>)}</div>
          </fieldset>
        )}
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
