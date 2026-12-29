import { useState, type FormEvent, type ReactNode } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayMonth, shortWeekday, weekday, weekOf, today } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { useStarts } from '../lib/programHooks.ts';
import { PLACES, timeOn, withTime, type Time } from '../lib/profile.ts';
import { useAnswer, useIntake, type Gear, type Intake } from '../lib/social.ts';
import { useLog } from '../lib/training.ts';
import { MOST, STEP, toKg, UNIT_NAMES } from '../lib/units.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { PagedSheet, usePages } from '../ui/PagedSheet.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { SettingRow } from '../ui/SettingRow.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';
import './profile.css';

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
  const planned = useStarts(me.workspaceId, me.userId).data?.some((s) => s.sections > 0);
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
      <p className="muted">A few answers, then {planned ? 'you start your plan' : `${me.coach} writes your first week`}. You can change them later.</p>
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

const dateName = (day: string) => `${dayMonth(day)}${day.slice(0, 4) === today().slice(0, 4) ? '' : ` ${day.slice(0, 4)}`}`;
const EMPTY: Intake = { goal: '', goal_day: null, days: [], slots: [], hurts: '', equipment: [] };

/** Everything someone told about themselves, one line each, to change at any time. */
export function AnswersSheet({ onClose }: { onClose: () => void }) {
  const me = useMember();
  const answers = useIntake(me.workspaceId, me.userId);
  const said = answers.data ?? EMPTY;
  const gear = said.equipment;
  const places = [...PLACES, ...gear.map((g) => g.place).filter((p) => !PLACES.includes(p))];
  const thingsAt = (place: string) => gear.find((g) => g.place === place)?.things ?? '';
  const withThings = (place: string, things: string): Gear[] => {
    const next = gear.some((g) => g.place === place) ? gear.map((g) => (g.place === place ? { place, things } : g)) : [...gear, { place, things }];
    return next.filter((g) => g.things);
  };
  const pages = {
    goal: { title: 'Goal', content: <TextPage label="What do you want most?" start={said.goal} max={200} ideas={GOALS} answer={(goal) => ({ goal })} /> },
    day: { title: 'On', content: <DatePage start={said.goal_day} /> },
    hurts: { title: 'What hurts', content: <TextPage label="What hurts, and when?" start={said.hurts} max={200} ideas={HURTS.filter((h) => h !== 'Somewhere else')} answer={(hurts) => ({ hurts })} /> },
    ...Object.fromEntries(places.map((p) => [`at ${p}`, { title: p, content: <TextPage label="What can you train with there?" hint="Such as dumbbells to 24 kg and a bench. Leave it empty if you don't train there." start={thingsAt(p)} max={300} answer={(things) => ({ equipment: withThings(p, things) })} /> }])),
    place: { title: 'Another place', content: <PlacePage gear={gear} taken={places} /> },
  };
  return (
    <PagedSheet title="Your answers" pages={pages} onClose={onClose}>
      {answers.isError && answers.data === undefined ? <Failed retry={() => void answers.refetch()} /> : answers.isPending ? <Loading /> : (
        <div className="answers">
          <p className="muted detail">{me.coach} sees these. Other clients don't.</p>
          <SettingRow name="Goal" value={said.goal || 'Not set'} page="goal" />
          <SettingRow name="On" value={said.goal_day ? dateName(said.goal_day) : 'No date'} page="day" />
          <Days slots={said.slots} />
          <SettingRow name="What hurts" value={said.hurts || 'Not set'} page="hurts" />
          {places.map((p) => <SettingRow key={p} name={p} value={thingsAt(p) || 'Not set'} page={`at ${p}`} />)}
          {gear.length < 10 && <AddPlace />}
        </div>
      )}
    </PagedSheet>
  );
}

function AddPlace() {
  const { open } = usePages();
  return <button type="button" className="chip" data-page="place" onClick={() => open('place')}><Icon name="plus" size={20} />Another place</button>;
}

const HALVES = [{ half: 'am', name: 'Morning', not: 'pm' }, { half: 'pm', name: 'Afternoon', not: 'am' }] as const;
/** The days of the mornings, and those of the afternoons. A tap is saved at once. */
function Days({ slots }: { slots: string[] }) {
  const answer = useAnswer(useMember());
  /** What was tapped, until all of it is saved or refused. */
  const [tapped, setTapped] = useState<string[] | null>(null);
  const now = tapped ?? slots;
  function toggle(day: number, half: 'am' | 'pm') {
    const time = timeOn(now, day);
    const on = { am: time !== null && time !== 'pm', pm: time !== null && time !== 'am' };
    on[half] = !on[half];
    const next: Time | null = on.am && on.pm ? 'both' : on.am ? 'am' : on.pm ? 'pm' : null;
    const all = withTime(now, day, next);
    setTapped(all);
    answer.mutate({ slots: all }, { onSettled: () => setTapped(null) }); // Runs only for the last tap.
  }
  return (
    <fieldset className="plain">
      <legend>Days you can train</legend>
      {HALVES.map(({ half, name, not }) => (
        <div key={half} className="slots" role="group" aria-label={name}>
          <p className="muted detail" aria-hidden="true">{name}</p>
          {weekOf(today()).map((d, i) => {
            const time = timeOn(now, i + 1);
            return <button key={d} type="button" aria-label={`${weekday(d)} ${name.toLowerCase()}`} aria-pressed={time !== null && time !== not} onClick={() => toggle(i + 1, half)}>{shortWeekday(d)}</button>;
          })}
        </div>
      ))}
      {answer.isError && <NotSaved error={answer.error} />}
    </fieldset>
  );
}

const NotSaved = ({ error }: { error: unknown }) => <p className="alert detail" role="alert">Your answer isn't saved. {explain(error)}</p>;

/** Saves one answer and goes back to the list. What was typed stays when it wasn't saved. */
function Page({ answer, wrong = false, children }: { answer: () => Partial<Intake>; /** Something has to change before it can be saved. */ wrong?: boolean; children: ReactNode }) {
  const save = useAnswer(useMember());
  const { back } = usePages();
  const send = (e: FormEvent) => { e.preventDefault(); save.mutate(answer(), { onSuccess: back }); };
  return (
    <form className="stack" onSubmit={send}>
      {children}
      {save.isError && <NotSaved error={save.error} />}
      <button className="btn wide tall" disabled={wrong || save.isPending}>{save.isPending ? 'Saving' : 'Save'}</button>
    </form>
  );
}

function TextPage({ label, hint, start, max, ideas = [], answer }: { label: string; hint?: string; start: string; max: number; ideas?: string[]; answer: (text: string) => Partial<Intake> }) {
  const [text, setText] = useState(start);
  return (
    <Page answer={() => answer(text.trim())}>
      <label className="field">{label}{hint && <small>{hint}</small>}<textarea className="in short" value={text} maxLength={max} onChange={(e) => setText(e.target.value)} /></label>
      {ideas.length > 0 && <div className="wrap">{ideas.map((o) => <button key={o} type="button" className="chip" aria-pressed={text === o} onClick={() => setText(o)}>{o}</button>)}</div>}
    </Page>
  );
}

function DatePage({ start }: { start: string | null }) {
  const [day, setDay] = useState(start ?? '');
  return (
    <Page answer={() => ({ goal_day: day || null })}>
      <label className="field">When is it?<small>The day of your race or goal. Leave it empty if there is none.</small><input type="date" className="in" value={day} max="2099-12-31" onChange={(e) => setDay(e.target.value)} /></label>
      {day && <button type="button" className="btn quiet wide" onClick={() => setDay('')}>No date</button>}
    </Page>
  );
}

function PlacePage({ gear, taken }: { gear: Gear[]; taken: string[] }) {
  const [place, setPlace] = useState('');
  const [things, setThings] = useState('');
  const known = taken.some((p) => p.toLowerCase() === place.trim().toLowerCase());
  return (
    <Page wrong={!place.trim() || !things.trim() || known} answer={() => ({ equipment: [...gear, { place: place.trim(), things: things.trim() }] })}>
      <label className="field">Where?<input className="in" value={place} maxLength={40} onChange={(e) => setPlace(e.target.value)} /></label>
      {known && <p className="alert detail" role="alert">You have this place already. Go back and open it.</p>}
      <label className="field">What can you train with there?<textarea className="in short" value={things} maxLength={300} onChange={(e) => setThings(e.target.value)} /></label>
    </Page>
  );
}
