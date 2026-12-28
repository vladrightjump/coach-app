import { useEffect, useRef, useState } from 'react';
import { useLog } from '../lib/training.ts';
import type { Exercise } from '../lib/types.ts';
import { clock, firstNumber, isLogged, prescription, target, type Item, type Part, type SetLog } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';

type Props = {
  part: Part;
  byId: Map<string, Exercise>;
  best: Map<string, number>;
  sets: SetLog[];
  seconds: number | null;
  userId: string;
  onFinish: (seconds: number | null) => void;
  onClose: () => void;
};

export function Session(props: Props) {
  useAwake();
  return (
    <Sheet label={props.part.name} className={`card full session ${props.part.kind}`} onClose={props.onClose}>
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

function Steps({ part, byId, best, sets, seconds, userId, onFinish }: Props) {
  const items = part.items.filter((i) => isLogged(i, byId.get(i.exercise_id)));
  const timed = part.score === 'time';
  const count = items.length + (timed ? 1 : 0);
  const logged = (i: Item) => sets.filter((s) => s.part_id === part.id && s.item_id === i.id);
  const [at, setAt] = useState(() => {
    const next = items.findIndex((i) => logged(i).length < i.sets!);
    return next >= 0 ? next : timed ? items.length : 0;
  });
  const close = useClose();
  const next = () => {
    if (at + 1 < count) return setAt(at + 1);
    onFinish(seconds);
    close();
  };
  const item = items[at];
  return (
    <>
      <SheetHead title={item?.name ?? part.name} />
      {count > 1 && (
        <div className="chips steps-nav" role="group" aria-label="Exercise">
          {items.map((i, n) => <button key={i.id} type="button" className="chip" aria-pressed={n === at} onClick={() => setAt(n)}>{i.name}{logged(i).length >= i.sets! && <Icon name="check" size={16} />}</button>)}
          {timed && <button type="button" className="chip" aria-pressed={at === items.length} onClick={() => setAt(items.length)}>Your time</button>}
        </div>
      )}
      {item
        ? <Sets key={item.id} part={part} item={item} exercise={byId.get(item.exercise_id)} goal={target(item, best.get(item.exercise_id))} all={sets} done={logged(item)} userId={userId} isLast={at + 1 >= count} onNext={next} />
        : <Time start={seconds} note={part.note} onSave={(s) => { onFinish(s); close(); }} />}
    </>
  );
}

type SetsProps = { part: Part; item: Item; exercise: Exercise | undefined; goal: number | null; all: SetLog[]; done: SetLog[]; userId: string; isLast: boolean; onNext: () => void };

function Sets({ part, item, exercise, goal, all, done, userId, isLast, onNext }: SetsProps) {
  const total = item.sets!;
  const lifts = item.kg !== null || item.pct !== null || exercise?.measure !== 'reps';
  const log = useLog(userId);
  const taken = new Map(done.map((s) => [s.set_no, s]));
  const free = Array.from({ length: total }, (_, i) => i + 1).find((n) => !taken.has(n));
  /** The set being filled in. Tapping a finished one opens it again. */
  const [again, setAgain] = useState<number | null>(null);
  const current = again ?? free ?? null;
  const [kg, setKg] = useState(() => {
    const here = done.toSorted((a, b) => b.set_no - a.set_no)[0]?.kg;
    const before = all.filter((s) => s.exercise_id === item.exercise_id && s.kg && s.day < part.day).toSorted((a, b) => b.day.localeCompare(a.day) || b.kg! - a.kg!)[0]?.kg;
    return here ?? goal ?? before ?? 20;
  });
  const [reps, setReps] = useState(() => firstNumber(item.reps) || 5);
  const rest = useRest();
  const top = Math.max(kg, 1, ...done.map((s) => (lifts ? (s.kg ?? 0) : (s.reps ?? 0))), lifts ? 0 : reps);

  function save() {
    if (current === null) return onNext();
    if (rest.left && again === null) return rest.stop();
    log({ table: 'set_logs', kind: 'save', row: { workspace_id: part.workspace_id, part_id: part.id, user_id: userId, item_id: item.id, set_no: current, exercise_id: item.exercise_id, day: part.day, kg: lifts ? kg : null, reps, done_at: new Date().toISOString() } });
    if (again === null && done.length + 1 < total) rest.start(item.rest ?? 90);
    setAgain(null);
  }
  function open(n: number) {
    const s = taken.get(n);
    if (!s) return;
    rest.stop();
    setAgain(n);
    if (s.kg !== null) setKg(s.kg);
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
        <p className="muted">{prescription(item) || `${total} sets`}{goal !== null && item.pct !== null ? `, so ${goal} kg` : ''}</p>
        <button type="button" className="ic" aria-label="Undo the last set" disabled={!done.length} onClick={undo}><Icon name="again" /></button>
      </div>
      <div className="tiles" style={{ '--n': total } as React.CSSProperties}>
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
          const s = taken.get(n);
          const now = n === current;
          const value = now ? (lifts ? kg : reps) : s ? (lifts ? s.kg : s.reps) : null;
          return (
            <button key={n} type="button" className="tile" data-state={now ? 'now' : s ? 'done' : 'next'} disabled={!s} aria-label={`Set ${n}${s ? `, ${lifts ? `${s.kg} kg, ` : ''}${s.reps} reps, change it` : ''}`}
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
            {lifts && <Stepper big label="kilograms" unit="kg" value={kg} onChange={setKg} step={2.5} min={0} max={1000} />}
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

function Time({ start, note, onSave }: { start: number | null; note: string; onSave: (seconds: number) => void }) {
  const [min, setMin] = useState(start ? String(Math.floor(start / 60)) : '');
  const [sec, setSec] = useState(start ? String(start % 60).padStart(2, '0') : '');
  const seconds = Number(min || 0) * 60 + Number(sec || 0);
  const valid = seconds > 0 && seconds <= 86_400 && Number(sec || 0) < 60;
  const digits = (s: string, n: number) => s.replace(/\D/g, '').slice(0, n);
  return (
    <form className="timing" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(seconds); }}>
      <p className="steps big-note">{note}</p>
      <div className="foot">
        <div className="time">
          <label><input inputMode="numeric" value={min} placeholder="0" autoComplete="off" onChange={(e) => setMin(digits(e.target.value, 3))} /><small>minutes</small></label>
          <b>:</b>
          <label><input inputMode="numeric" value={sec} placeholder="00" autoComplete="off" onChange={(e) => setSec(digits(e.target.value, 2))} /><small>seconds</small></label>
        </div>
        <button className="btn wide tall" disabled={!valid}>Save your time</button>
      </div>
    </form>
  );
}
