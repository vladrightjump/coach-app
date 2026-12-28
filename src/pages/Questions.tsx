import { useState, type ReactNode } from 'react';
import { useLibrary } from '../lib/data.ts';
import { shortWeekday, weekday, weekOf, today } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { useAnswer } from '../lib/social.ts';
import { useLog } from '../lib/training.ts';
import { MOST, STEP, toKg, UNIT_NAMES } from '../lib/units.ts';
import { Face } from '../ui/Face.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Failed } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';

const GOALS = ['First race', 'Get stronger', 'Get fitter', 'Lose weight', 'Feel better'];
const HURTS = ['Nothing', 'Knee', 'Back', 'Shoulder', 'Somewhere else'];

/** Four questions after joining, one card open at a time. They help the coach write the first week. */
export function Questions() {
  const me = useMember();
  const { unit } = me.settings;
  const [open, setOpen] = useState(0);
  const [goal, setGoal] = useState('');
  const [days, setDays] = useState<number[]>([]);
  const [squat, setSquat] = useState(60);
  /** Null until they answer, false when they don't know it. */
  const [knows, setKnows] = useState<boolean | null>(null);
  const [hurts, setHurts] = useState('');
  const library = useLibrary(me.workspaceId);
  const log = useLog(me.userId);
  const answer = useAnswer(me);
  if (library.isError && !library.data) return <main className="gate"><Failed retry={() => void library.refetch()} /></main>;
  const lift = library.data?.find((e) => e.name.toLowerCase() === 'back squat');
  const week = weekOf(today());
  const done = [goal !== '', days.length > 0, (library.data && !lift) || knows !== null, hurts !== ''];
  const left = done.filter((d) => !d).length;

  /** Goes on to the first question that has no answer yet. */
  const next = (from: number) => setOpen([0, 1, 2, 3].find((i) => i !== from && !done[i]) ?? -1);
  function send() {
    if (knows && lift) log({ table: 'best_lifts', kind: 'save', row: { workspace_id: me.workspaceId, user_id: me.userId, exercise_id: lift.id, kg: toKg(squat, unit), updated_at: new Date().toISOString() } });
    answer.mutate({ goal, days: days.toSorted(), hurts });
  }
  const card = (at: number, kind: string, question: string, said: string, body: ReactNode) => (
    <section className={`card ${kind}`}>
      <button type="button" className="card-top" aria-expanded={open === at} onClick={() => setOpen(open === at ? -1 : at)}><b>{question}</b><span className="muted detail">{said}</span></button>
      <div className="fold" data-open={open === at} inert={open !== at}><div><div className="card-body">{body}</div></div></div>
    </section>
  );
  const pick = (at: number, options: string[], value: string, set: (v: string) => void) => (
    <div className="wrap">{options.map((o) => <button key={o} type="button" className="chip" aria-pressed={value === o} onClick={() => { set(o); next(at); }}>{o}</button>)}</div>
  );
  return (
    <main className="ask">
      <Face name={me.coach} />
      <h1>{me.coach} invited you</h1>
      <p className="muted">A few answers, then {me.coach} writes your first week.</p>
      <div className="pile">
        {card(0, 'warm_up', 'What do you want most?', goal, pick(0, GOALS, goal, setGoal))}
        {card(1, 'strength', 'When can you train?', days.toSorted().map((d) => shortWeekday(week[d - 1]!)).join(', '), (
          <>
            <div className="wrap">{week.map((d, i) => <button key={d} type="button" className="chip" aria-label={weekday(d)} aria-pressed={days.includes(i + 1)} onClick={() => setDays((all) => (all.includes(i + 1) ? all.filter((x) => x !== i + 1) : [...all, i + 1]))}>{shortWeekday(d)}</button>)}</div>
            <button type="button" className="btn" disabled={!days.length} onClick={() => next(1)}>These days</button>
          </>
        ))}
        {lift && card(2, 'engine', 'Best back squat?', knows ? `${squat} ${unit}` : knows === false ? "Don't know" : '', (
          <>
            <p className="muted detail">The most you can lift once. A guess is fine.</p>
            <Stepper big label={UNIT_NAMES[unit]} unit={unit} value={squat} onChange={setSquat} step={STEP[unit]} min={STEP[unit]} max={MOST[unit]} />
            <div className="inline">
              <button type="button" className="btn" onClick={() => { setKnows(true); next(2); }}>That's it</button>
              <button type="button" className="btn quiet" onClick={() => { setKnows(false); next(2); }}>I don't know</button>
            </div>
          </>
        ))}
        {card(3, 'easy', 'Does anything hurt?', hurts, pick(3, HURTS, hurts, setHurts))}
      </div>
      {answer.isError && <p className="alert detail" role="alert">{explain(answer.error)}</p>}
      <div className="stack">
        <button type="button" className="btn wide tall" disabled={left > 0 || library.isPending || answer.isPending} onClick={send}>{left ? `${left} ${left === 1 ? 'answer' : 'answers'} left` : `Send to ${me.coach}`}</button>
        <button type="button" className="btn quiet wide" disabled={answer.isPending} onClick={() => answer.mutate({ goal: '', days: [], hurts: '' })}>Skip the questions</button>
      </div>
    </main>
  );
}
