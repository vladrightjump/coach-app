import { useEffect, useRef, useState } from 'react';
import { markOf } from '../lib/format.ts';
import { useLastTime, useLog } from '../lib/training.ts';
import type { Exercise } from '../lib/types.ts';
import { MOST, STEP, toKg, toUnit, UNIT_NAMES, weight, type Unit } from '../lib/units.ts';
import { clock, firstNumber, isLogged, prescription, resultText, target, titleOf, type Item, type Part, type Result, type SetLog } from '../lib/workout.ts';
import { FormatLine } from '../ui/FormatLine.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Mark } from '../ui/Mark.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';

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

function Steps({ letter, part, byId, best, sets, result, userId, unit, onFinish }: Props) {
  const items = part.items.filter((i) => isLogged(i, byId.get(i.exercise_id)));
  /** Something to log for the whole part, after its sets. */
  const whole = part.score !== 'done';
  const count = items.length + (whole ? 1 : 0);
  const logged = (i: Item) => sets.filter((s) => s.part_id === part.id && s.item_id === i.id);
  const [at, setAt] = useState(() => {
    const next = items.findIndex((i) => logged(i).length < i.sets!);
    return next >= 0 ? next : whole ? items.length : 0;
  });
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
        <div className="chips steps-nav" role="group" aria-label="Exercise">
          {items.map((i, n) => <button key={i.id} type="button" className="chip" aria-pressed={n === at} onClick={() => setAt(n)}><Mark>{markOf(part, letter, part.items.indexOf(i))}</Mark>{i.name}{logged(i).length >= i.sets! && <Icon name="check" size={16} />}</button>)}
          {whole && <button type="button" className="chip" aria-pressed={at === items.length} onClick={() => setAt(items.length)}>{part.score === 'rounds' ? 'Your rounds' : 'Your time'}</button>}
        </div>
      )}
      {item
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
    const before = all.filter((s) => s.exercise_id === item.exercise_id && s.kg && s.day < part.day).toSorted((a, b) => b.day.localeCompare(a.day) || b.kg! - a.kg!)[0]?.kg;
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
            <button key={n} type="button" className="tile" data-state={now ? 'now' : s ? 'done' : 'next'} disabled={!s} aria-label={`Set ${n}${s ? `, ${lifts ? `${weight(s.kg ?? 0, unit)}, ` : ''}${s.reps} reps, change it` : ''}`}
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
            <Stepper big={!lifts} label="reps" unit="reps" value={reps} onChange={(v) => setReps(Math.round(v))} step={1} min={0} max={1000} />
          </>
        )}
        <button type="button" className="btn wide tall log" onClick={save}>
          <span className="rest" aria-hidden="true" style={{ transform: `scaleX(${rest.left && again === null ? rest.left / rest.of : 0})` }} />
          <span>{text}</span>
        </button>
        {current !== null && done.length > 0 && <button type="button" className="btn quiet wide" onClick={onNext}>{isLast ? 'Finish here' : 'Skip to the next exercise'}</button>}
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

/** Starts from the last time, so most people only change a digit or two. */
function Time({ start, part, me, onSave }: { start: number | null; part: Part; me: string; onSave: (seconds: number) => void }) {
  const last = useLastTime(me, part);
  const [typed, setTyped] = useState<{ min: string; sec: string } | null>(null);
  const from = start ?? last.data ?? null;
  const { min, sec } = typed ?? { min: from ? String(Math.floor(from / 60)) : '', sec: from ? String(from % 60).padStart(2, '0') : '' };
  const seconds = Number(min || 0) * 60 + Number(sec || 0);
  const valid = seconds > 0 && seconds <= 86_400 && Number(sec || 0) < 60;
  const digits = (s: string, n: number) => s.replace(/\D/g, '').slice(0, n);
  const add = (by: number) => {
    const next = Math.min(86_400, Math.max(0, seconds + by));
    setTyped({ min: String(Math.floor(next / 60)), sec: String(next % 60).padStart(2, '0') });
  };
  const column = (name: 'minutes' | 'seconds', value: string, by: number) => (
    <div role="group" aria-label={name}>
      <button type="button" className="ic" aria-label={`More ${name}`} onClick={() => add(by)}><Icon name="plus" /></button>
      <input aria-label={name} inputMode="numeric" value={value} placeholder={by === 60 ? '0' : '00'} autoComplete="off" onFocus={(e) => e.target.select()}
        onChange={(e) => setTyped(by === 60 ? { min: digits(e.target.value, 3), sec } : { min, sec: digits(e.target.value, 2) })} />
      <button type="button" className="ic" aria-label={`Less ${name}`} disabled={seconds < by} onClick={() => add(-by)}><Icon name="minus" /></button>
    </div>
  );
  return (
    <form className="timing" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(seconds); }}>
      <div className="foot">
        <div className="time">{column('minutes', min, 60)}<b>:</b>{column('seconds', sec, 1)}</div>
        <p className="muted detail last">{last.data ? `Last time ${clock(last.data)}` : 'Minutes and seconds'}</p>
        <button className="btn wide tall" disabled={!valid}>{valid ? `Save ${clock(seconds)}` : 'Save your time'}</button>
      </div>
    </form>
  );
}
