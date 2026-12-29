import { useEffect, useRef, useState } from 'react';
import { calm } from '../lib/device.ts';
import { markOf } from '../lib/format.ts';
import { isTest } from '../lib/test.ts';
import { useLastTime, useLog } from '../lib/training.ts';
import type { Exercise } from '../lib/types.ts';
import { MOST, STEP, toKg, toUnit, UNIT_NAMES, weight, type Unit } from '../lib/units.ts';
import { clock, firstNumber, isLogged, prescription, resultText, target, titleOf, type Item, type Part, type Result, type SetLog } from '../lib/workout.ts';
import { FormatLine } from '../ui/FormatLine.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Mark } from '../ui/Mark.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { TimeForm } from '../ui/TimeForm.tsx';
import { TestResult } from './TestResult.tsx';

type Props = {
  letter: string;
  part: Part;
  byId: Map<string, Exercise>;
  best: Map<string, number>;
  sets: SetLog[];
  /** What was logged for the whole part before. */
  result: Result | null;
  userId: string;
  unit: Unit;
  /** The card it grows out of. */
  from: () => DOMRect | undefined;
  onFinish: (result: Result) => void;
  onClose: () => void;
};

export function Session(props: Props) {
  useAwake();
  useNoBounce();
  return (
    <Sheet label={titleOf(props.part)} className={`card full session ${props.part.kind}`} from={props.from} onClose={props.onClose}>
      <Steps {...props} />
    </Sheet>
  );
}

/** Keeps the screen on while someone trains, where the phone allows it. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (over) await next.release();
        else lock = next;
      } catch {
        // Low battery, for example. Logging works the same without it.
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
}

/** A finger that taps twice within this time and place means one tap. */
const BOUNCE = { ms: 400, px: 24 };
/** The second tap of a finger would save what the next step starts with, because its button stands in the same place. A key, or a tap after a change, is always meant. */
function useNoBounce() {
  useEffect(() => {
    let last: { button: Element | null; sheet: Element | null; x: number; y: number; at: number } | null = null;
    const click = (e: MouseEvent) => {
      const target = e.target as Element;
      // Kept from the moment of the tap, because the first button is gone by the second one.
      const now = { button: target.closest('button'), sheet: target.closest('dialog'), x: e.clientX, y: e.clientY, at: performance.now() };
      const bounced = e.detail > 0 && last && now.button !== last.button && now.sheet === last.sheet && now.at - last.at < BOUNCE.ms && Math.hypot(now.x - last.x, now.y - last.y) < BOUNCE.px;
      if (!bounced) return void (last = e.detail > 0 ? now : null);
      e.preventDefault();
      e.stopPropagation();
    };
    const changed = () => { last = null; };
    document.addEventListener('click', click, true);
    document.addEventListener('input', changed, true);
    return () => {
      document.removeEventListener('click', click, true);
      document.removeEventListener('input', changed, true);
    };
  }, []);
}

function Steps({ letter, part, byId, best, sets, result, userId, unit, onFinish }: Props) {
  const testing = isTest(part);
  const items = testing ? part.items : part.items.filter((i) => isLogged(i, byId.get(i.exercise_id)));
  /** Something to log for the whole part, after its sets. */
  const whole = part.score !== 'done';
  const count = items.length + (whole ? 1 : 0);
  const logged = (i: Item) => sets.filter((s) => s.part_id === part.id && s.item_id === i.id);
  /** A test has one result, the rest one for each set. */
  const isDone = (i: Item) => logged(i).length >= (testing ? 1 : i.sets!);
  const [at, setAt] = useState(() => {
    const next = items.findIndex((i) => !isDone(i));
    return next >= 0 ? next : whole ? items.length : 0;
  });
  const chips = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  /** The one they are at is always in sight, also when there are more than fit. */
  useEffect(() => {
    const row = chips.current;
    const chip = row?.querySelector('[aria-pressed=true]')?.getBoundingClientRect();
    if (row && chip) row.scrollBy({ left: chip.left + chip.width / 2 - row.getBoundingClientRect().left - row.clientWidth / 2, behavior: shown.current && !calm() ? 'smooth' : 'auto' });
    shown.current = true;
  }, [at]);
  const close = useClose();
  const before = { seconds: result?.seconds ?? null, rounds: result?.rounds ?? null, reps: result?.reps ?? null };
  const next = () => {
    if (at + 1 < count) return setAt(at + 1);
    onFinish(before);
    close();
  };
  const save = (r: Partial<Result>) => {
    onFinish({ seconds: null, rounds: null, reps: null, ...r });
    close();
  };
  const item = items[at];
  return (
    <>
      <SheetHead title={item?.name ?? titleOf(part)} />
      {count > 1 && (
        <div ref={chips} className="chips steps-nav" role="group" aria-label="Exercise">
          {items.map((i, n) => <button key={i.id} type="button" className="chip" aria-pressed={n === at} onClick={() => setAt(n)}><Mark>{markOf(part, letter, part.items.indexOf(i))}</Mark>{i.name}{isDone(i) && <Icon name="check" size={16} />}</button>)}
          {whole && <button type="button" className="chip" aria-pressed={at === items.length} onClick={() => setAt(items.length)}>{part.score === 'rounds' ? 'Your rounds' : 'Your time'}</button>}
        </div>
      )}
      {item && testing && <TestResult key={item.id} part={part} item={item} best={best.get(item.exercise_id)} all={sets} userId={userId} unit={unit} isLast={at + 1 >= count} onNext={next} />}
      {testing ? null : item
        ? <Sets key={item.id} part={part} item={item} exercise={byId.get(item.exercise_id)} unit={unit} goal={target(item, best.get(item.exercise_id), unit)} all={sets} done={logged(item)} userId={userId} isLast={at + 1 >= count} onNext={next} />
        : (
          <>
            <Work letter={letter} part={part} best={best} unit={unit} />
            {part.score === 'rounds' ? <Rounds start={before} onSave={save} /> : <Time start={before.seconds} part={part} me={userId} onSave={(seconds) => save({ seconds })} />}
          </>
        )}
    </>
  );
}

/** What to do, to look at between two exercises. */
function Work({ letter, part, best, unit }: Pick<Props, 'letter' | 'part' | 'best' | 'unit'>) {
  return (
    <div className="work">
      <FormatLine part={part} />
      {part.items.length > 0 && <ul>{part.items.map((i, n) => <li key={i.id}><b><Mark>{markOf(part, letter, n)}</Mark>{i.name}</b><span>{prescription(i, best.get(i.exercise_id), unit)}</span></li>)}</ul>}
      {part.note && <p className="steps">{part.note}</p>}
    </div>
  );
}

function Rounds({ start, onSave }: { start: Result; onSave: (r: Pick<Result, 'rounds' | 'reps'>) => void }) {
  const [rounds, setRounds] = useState(start.rounds ?? 0);
  const [reps, setReps] = useState(start.reps ?? 0);
  return (
    <div className="foot">
      <Stepper big label="full rounds" unit="rounds" value={rounds} onChange={(v) => setRounds(Math.round(v))} step={1} min={0} max={1000} />
      <Stepper label="extra reps" unit="extra reps" value={reps} onChange={(v) => setReps(Math.round(v))} step={1} min={0} max={10_000} />
      <button type="button" className="btn wide tall" disabled={!rounds && !reps} onClick={() => onSave({ rounds, reps })}>{rounds || reps ? `Save ${resultText({ seconds: null, rounds, reps })}` : 'Save your rounds'}</button>
    </div>
  );
}

type SetsProps = { part: Part; item: Item; exercise: Exercise | undefined; unit: Unit; goal: number | null; all: SetLog[]; done: SetLog[]; userId: string; isLast: boolean; onNext: () => void };

function Sets({ part, item, exercise, unit, goal, all, done, userId, isLast, onNext }: SetsProps) {
  const total = item.sets!;
  const lifts = item.kg !== null || item.pct !== null || exercise?.measure !== 'reps';
  const log = useLog(userId);
  const taken = new Map(done.map((s) => [s.set_no, s]));
  const free = Array.from({ length: total }, (_, i) => i + 1).find((n) => !taken.has(n));
  /** The set being filled in. Tapping a finished one opens it again. */
  const [again, setAgain] = useState<number | null>(null);
  const current = again ?? free ?? null;
  /** In the unit they see. It is turned into kilograms when it is saved. */
  const [load, setLoad] = useState(() => {
    const here = done.toSorted((a, b) => b.set_no - a.set_no)[0]?.kg;
    const before = all.filter((s) => s.exercise_id === item.exercise_id && s.kg && !s.test && s.day < part.day).toSorted((a, b) => b.day.localeCompare(a.day) || b.kg! - a.kg!)[0]?.kg;
    return toUnit(here ?? goal ?? before ?? 20, unit);
  });
  const [reps, setReps] = useState(() => firstNumber(item.reps) || 5);
  const rest = useRest();
  const top = Math.max(lifts ? load : 1, 1, ...done.map((s) => (lifts ? toUnit(s.kg ?? 0, unit) : (s.reps ?? 0))), lifts ? 0 : reps);

  function save() {
    if (current === null) return onNext();
    if (rest.left && again === null) return rest.stop();
    log({ table: 'set_logs', kind: 'save', row: { workspace_id: part.workspace_id, part_id: part.id, user_id: userId, item_id: item.id, set_no: current, exercise_id: item.exercise_id, day: part.day, kg: lifts ? toKg(load, unit) : null, reps, planned_kg: !lifts ? null : again !== null ? (taken.get(again)?.planned_kg ?? null) : goal, done_at: new Date().toISOString() } });
    if (again === null && done.length + 1 < total) rest.start(item.rest ?? 90);
    setAgain(null);
  }
  function open(n: number) {
    const s = taken.get(n);
    if (!s) return;
    rest.stop();
    setAgain(n);
    if (s.kg !== null) setLoad(toUnit(s.kg, unit));
    if (s.reps !== null) setReps(s.reps);
  }
  function undo() {
    const last = done.toSorted((a, b) => b.set_no - a.set_no)[0];
    if (!last) return;
    rest.stop();
    setAgain(null);
    log({ table: 'set_logs', kind: 'remove', row: { ...last } });
  }
  const text = current === null ? (isLast ? 'Finish' : 'Next exercise') : again !== null ? `Change set ${again}` : rest.left ? `Rest ${clock(rest.left)}, tap to skip` : `Log set ${current}`;
  return (
    <>
      <div className="between">
        <p className="muted">{prescription(item, undefined, unit) || `${total} sets`}{goal !== null && item.pct !== null ? `, so ${weight(goal, unit)}` : ''}</p>
        <button type="button" className="ic" aria-label="Undo the last set" disabled={!done.length} onClick={undo}><Icon name="again" /></button>
      </div>
      <div className="tiles" style={{ '--n': total } as React.CSSProperties}>
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
          const s = taken.get(n);
          const now = n === current;
          const value = now ? (lifts ? load : reps) : s ? (lifts ? toUnit(s.kg ?? 0, unit) : s.reps) : null;
          return (
            <button key={n} type="button" className="tile" data-state={now ? 'now' : s ? 'done' : 'next'} disabled={!s} aria-label={`Set ${n}${s ? `, ${lifts ? `${weight(s.kg ?? 0, unit)}, ` : ''}${s.reps} ${s.reps === 1 ? 'rep' : 'reps'}, change it` : ''}`}
              style={{ height: `${value === null ? 34 : 34 + 66 * Math.max(0, 1 - ((top - value) / top) * 2.5)}%` }} onClick={() => open(n)}>
              <b>{value}</b>
              <small>{s && lifts && !now ? `× ${s.reps}` : n}</small>
            </button>
          );
        })}
      </div>
      <div className="foot">
        {current !== null && (
          <>
            {lifts && <Stepper big label={UNIT_NAMES[unit]} unit={unit} value={load} onChange={setLoad} step={STEP[unit]} min={0} max={MOST[unit]} />}
            <Stepper big={!lifts} label="reps" unit={reps === 1 ? 'rep' : 'reps'} value={reps} onChange={(v) => setReps(Math.round(v))} step={1} min={0} max={1000} />
          </>
        )}
        {/* Above the main button, which then stays in its place when this one comes. */}
        {current !== null && <button type="button" className="btn quiet wide skip" data-off={!done.length} onClick={onNext}>{isLast ? 'Finish here' : 'Skip to the next exercise'}</button>}
        <button type="button" className="btn wide tall log" onClick={save}>
          <span className="rest" aria-hidden="true" style={{ transform: `scaleX(${rest.left && again === null ? rest.left / rest.of : 0})` }} />
          <span>{text}</span>
        </button>
      </div>
    </>
  );
}

/** Counts down from a point in time, so it stays right when the phone was locked. */
function useRest() {
  const [until, setUntil] = useState(0);
  const [of, setOf] = useState(90);
  const [now, setNow] = useState(0);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const running = until > 0;
  const buzz = useRef(false);
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      setNow(Date.now());
      if (Date.now() < until) return;
      setUntil(0);
      if (buzz.current && 'vibrate' in navigator) navigator.vibrate([120, 80, 120]);
      buzz.current = false;
    };
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [running, until]);
  return {
    left: running ? left : 0,
    of,
    start: (seconds: number) => {
      buzz.current = true;
      setOf(seconds);
      setNow(Date.now());
      setUntil(Date.now() + seconds * 1000);
    },
    stop: () => setUntil(0),
  };
}

function Time({ start, part, me, onSave }: { start: number | null; part: Part; me: string; onSave: (seconds: number) => void }) {
  const last = useLastTime(me, part);
  return <TimeForm start={start} last={last.data ?? null} onSave={onSave} />;
}
