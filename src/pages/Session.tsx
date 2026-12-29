import { useEffect, useRef, useState, type ReactNode } from 'react';
import { calm } from '../lib/device.ts';
import { markOf } from '../lib/format.ts';
import { useSaveScore } from '../lib/ranking.ts';
import { askFor } from '../lib/records.ts';
import { asksOf, yourScore, answersOf, hasAnswer } from '../lib/scores.ts';
import { isTest } from '../lib/test.ts';
import { useLog } from '../lib/training.ts';
import type { Exercise } from '../lib/types.ts';
import { MOST, STEP, toKg, toUnit, UNIT_NAMES, weight, type Unit } from '../lib/units.ts';
import { hasVersions, inVersion, isGone, MAIN, versionName, versionsOf } from '../lib/versions.ts';
import { amountOfSet, clock, effortHint, firstNumber, isLogged, loadText, many, prescribed, setsOf, setTarget, shareOfSet, target, timeAndEffort, titleOf, type Item, type Part, type PartLog, type PlanSet, type SetLog } from '../lib/workout.ts';
import { Extras } from '../ui/Extras.tsx';
import { FormatLine } from '../ui/FormatLine.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Mark } from '../ui/Mark.tsx';
import { extrasOf } from '../ui/Marks.tsx';
import { Note } from '../ui/Note.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { SessionComments } from './Comments.tsx';
import { NotDone } from './NotDone.tsx';
import { ScoreForm } from './ScoreForm.tsx';
import { VersionTabs } from './section/Versions.tsx';
import { TestResult } from './TestResult.tsx';
import './session.css';

type Props = {
  letter: string;
  part: Part;
  /** The id of the version they did, started or are offered. */
  version: string;
  /** They chose another one. */
  onVersion: (id: string) => void;
  byId: Map<string, Exercise>;
  best: Map<string, number>;
  /** What they weigh, when they told. */
  body: number | null | undefined;
  /** Asks for it. */
  onWeigh: () => void;
  /** True when an exercise counts from a record this person doesn't have yet. */
  missing: (item: Item) => boolean;
  /** Asks for that record. */
  onAsk: (item: Item) => void;
  sets: SetLog[];
  /** What was logged for the whole part before. */
  result: PartLog | null;
  userId: string;
  unit: Unit;
  /** The card it grows out of. */
  from: () => DOMRect | undefined;
  /** Its result was saved, so it is done. */
  onDone: () => void;
  /** Takes back that a section is done. */
  onUndo: () => void;
  onClose: () => void;
};

export function Session(props: Props) {
  useAwake();
  useNoBounce();
  const { part, sets, result } = props;
  const own = sets.filter((s) => s.part_id === part.id);
  const gone = isGone(part, result);
  const several = hasVersions(part);
  const [picked, setPicked] = useState<string | null>(null);
  const version = picked ?? props.version;
  /** Something to look at before the start. With nothing to log it is on the only step. */
  const more = extrasOf(part).length > 0 && toLog(inVersion(part, version), props.byId).length + asksOf(part).length > 0;
  /** The first step, only when there is something in it. */
  const [starting, setStarting] = useState((several || more) && !result && !own.length);
  const log = useLog(props.userId);
  /** A score or a comment that isn't saved yet, so a stray swipe doesn't close the sheet. */
  const [score, setScore] = useState(false);
  const [words, setWords] = useState(false);
  function pick(id: string) {
    if (id !== version && own.length) {
      own.forEach((s) => log({ table: 'set_logs', kind: 'remove', row: { ...s } }));
      if (result) props.onUndo();
    }
    setPicked(id);
    props.onVersion(id);
    setStarting(false);
  }
  return (
    <Sheet label={titleOf(props.part)} className={`card full session ${props.part.kind}`} from={props.from} guard={score || words} onClose={props.onClose}>
      {starting ? <Start {...props} version={version} own={own.length} onPick={pick} />
        // The exercises of a version that is gone can't be logged any more.
        : <Steps key={version} {...props} version={version} part={gone && !picked ? { ...part, items: [] } : inVersion(part, version)} onTyped={setScore} onChoose={several || more ? () => setStarting(true) : undefined} />}
      <SessionComments part={props.part} done={props.result !== null} onTyped={setWords} />
    </Sheet>
  );
}

/** The exercises with something to log. */
const toLog = (part: Part, byId: Props['byId']) => (isTest(part) ? part.items : part.items.filter((i) => isLogged(i, byId.get(i.exercise_id))));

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

type StartProps = Props & { /** How many sets they logged. */ own: number; onPick: (version: string) => void };
/** What to know before the start: the versions to choose from, with the one they did the last time open, the tips, and what to look at. */
function Start({ letter, part, version, best, body, unit, missing, onAsk, own, result, onPick }: StartProps) {
  const all = versionsOf(part);
  const [open, setOpen] = useState(all.some((v) => v.id === version) ? version : MAIN);
  const [asking, setAsking] = useState(false);
  const { name, about } = all.find((v) => v.id === open)!;
  const old = versionName(part, { version, version_name: result?.version_name });
  const lost = many(own, isTest(part) ? 'result' : 'set');
  const other = open !== version;
  return (
    <>
      <SheetHead title={titleOf(part)} />
      {timeAndEffort(part) && <p className="muted detail">{timeAndEffort(part)}</p>}
      {all.length > 1 && <VersionTabs part={part} value={open} onChange={setOpen} />}
      {about && <p className="detail versions-about">{about}</p>}
      <Work letter={letter} part={inVersion(part, open)} best={best} body={body} unit={unit} missing={missing} onAsk={onAsk} />
      <Extras part={part} />
      <div className="foot"><button type="button" className="btn wide tall" onClick={() => (other && own ? setAsking(true) : onPick(open))}>{!own && !result ? 'Start' : other ? `Change to ${name}` : 'Continue'}</button></div>
      {asking && (
        <Sheet label={`Change to ${name}?`} onClose={() => setAsking(false)}>
          <SheetHead title={`Change to ${name}?`} />
          <AskChange words={`You logged ${lost}${old && ` of ${old}`}. ${own === 1 ? 'It goes' : 'They go'} away when you change, because ${name} has its own exercises.`} keep={`Keep my ${isTest(part) ? 'results' : 'sets'}`} onKeep={() => setOpen(version)} onChange={() => onPick(open)} />
        </Sheet>
      )}
    </>
  );
}
function AskChange({ words, keep, onKeep, onChange }: { words: string; keep: string; onKeep: () => void; onChange: () => void }) {
  const close = useClose();
  return (
    <div className="stack">
      <p>{words}</p>
      <button type="button" className="btn wide tall danger" onClick={() => { onChange(); close(); }}>Change</button>
      <button type="button" className="btn quiet wide" onClick={() => { onKeep(); close(); }}>{keep}</button>
    </div>
  );
}

function Steps({ letter, part, version, byId, best, body, onWeigh, missing, onAsk, sets, result, userId, unit, onDone, onUndo, onTyped, onChoose }: Props & { /** Whether something typed isn't saved yet. */ onTyped: (is: boolean) => void; /** Goes back to the first step. Nothing when there is none. */ onChoose: (() => void) | undefined }) {
  const testing = isTest(part);
  const items = toLog(part, byId);
  /** Something to log for the whole part, after its sets. */
  const whole = asksOf(part).length > 0;
  const count = items.length + (whole ? 1 : 0);
  /** Without what was logged in a set the coach took away since. */
  const logged = (i: Item) => sets.filter((s) => s.part_id === part.id && s.item_id === i.id && (testing || s.set_no <= setsOf(i).length));
  /** A test has one result, the rest one for each set. */
  const isDone = (i: Item) => logged(i).length >= (testing ? 1 : setsOf(i).length);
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
  /** Done, and in this version. */
  const saved = result !== null && (result.version ?? MAIN) === version;
  const mine = onChoose && <button type="button" className="see small its-version" onClick={onChoose}><span>{hasVersions(part) ? `${versionName(part, { version, version_name: result?.version_name })}. Change version` : `See the ${extrasOf(part).map((m) => (m === 'tips' ? 'tips' : 'pictures and videos')).join(', ')}`}</span></button>;
  const close = useClose();
  const toast = useToast();
  const saveScore = useSaveScore(userId);
  const over = () => {
    onDone();
    close();
  };
  const finish = () => {
    // What was logged for all of it stays when only a set or the version changes.
    if (!saved) saveScore(part, answersOf(part, result), false, version);
    over();
  };
  const own = sets.filter((s) => s.part_id === part.id);
  /** A section without its last set isn't done any more, unless it has a result of its own. */
  const removed = () => {
    if (!result || own.length > 1 || hasAnswer(result)) return;
    onUndo();
    toast({ text: `Nothing is logged now, so ${titleOf(part)} isn't done any more.` });
  };
  const notDone = result && <NotDone part={part} log={result} unit={unit} sets={own.length > 0} className={count ? 'see small not-done' : 'btn quiet wide tall'} onUndo={() => { onUndo(); close(); }} />;
  const next = () => (at + 1 < count ? setAt(at + 1) : finish());
  const item = items[at];
  if (!count) return (
    <>
      <SheetHead title={titleOf(part)} />
      {mine}
      <Work letter={letter} part={part} best={best} body={body} unit={unit} missing={missing} onAsk={onAsk} />
      <Extras part={part} />
      <div className="foot">
        {saved ? notDone : <button type="button" className="btn wide tall" onClick={finish}>Mark as done</button>}
      </div>
    </>
  );
  return (
    <>
      <SheetHead title={item?.name ?? titleOf(part)} />
      {mine}
      {count > 1 && (
        <div ref={chips} className="chips steps-nav" role="group" aria-label="Exercise">
          {items.map((i, n) => <button key={i.id} type="button" className="chip" aria-pressed={n === at} onClick={() => setAt(n)}><Mark>{markOf(part, letter, part.items.indexOf(i))}</Mark>{i.name}{isDone(i) && <Icon name="check" size={16} />}</button>)}
          {whole && <button type="button" className="chip" aria-pressed={at === items.length} onClick={() => setAt(items.length)}>Your {yourScore(part.score)}</button>}
        </div>
      )}
      {item && testing && <TestResult key={item.id} part={part} item={item} best={best.get(item.exercise_id)} all={sets} userId={userId} unit={unit} isLast={at + 1 >= count} onNext={next} onRemoved={removed} />}
      {testing ? null : item
        ? <Sets key={item.id} part={part} item={item} exercise={byId.get(item.exercise_id)} unit={unit} best={best.get(item.exercise_id)} goal={(n) => (item.plan ? setTarget(item.plan[n - 1]!, best.get(item.exercise_id), unit, body) : target(item, best.get(item.exercise_id), unit))} body={body} onWeigh={onWeigh} ask={missing(item) ? <Ask item={item} unit={unit} onAsk={onAsk} /> : null} all={sets} done={logged(item)} userId={userId} isLast={at + 1 >= count} onNext={next} onRemoved={removed} />
        : (
          <>
            <Work letter={letter} part={part} best={best} body={body} unit={unit} missing={missing} onAsk={onAsk} />
            <ScoreForm part={part} result={result} me={userId} unit={unit} version={version} onSaved={over} onTyped={onTyped} />
          </>
        )}
      {notDone}
    </>
  );
}

/** What to do, to look at between two exercises. */
function Work({ letter, part, best, body, unit, missing, onAsk }: Pick<Props, 'letter' | 'part' | 'best' | 'body' | 'unit' | 'missing' | 'onAsk'>) {
  return (
    <div className="work">
      <FormatLine part={part} />
      {part.items.length > 0 && <ul>{part.items.map((i, n) => <li key={i.id}><b><Mark>{markOf(part, letter, n)}</Mark>{i.name}</b><span>{prescribed(i, best.get(i.exercise_id), unit, body)}</span>{missing(i) && <Ask item={i} unit={unit} onAsk={onAsk} />}</li>)}</ul>}
      {part.note && <Note text={part.note} />}
    </div>
  );
}

const Ask = ({ item, unit, onAsk }: { item: Item; unit: Unit } & Pick<Props, 'onAsk'>) => <button type="button" className="see small" onClick={() => onAsk(item)}>{askFor(item.from!, unit)}</button>;

type SetsProps = { part: Part; item: Item; exercise: Exercise | undefined; unit: Unit; best: number | undefined; /** The planned weight of a set. */ goal: (set: number) => number | null; body: Props['body']; onWeigh: () => void; /** The button that asks for a missing record. */ ask: ReactNode; all: SetLog[]; done: SetLog[]; userId: string; isLast: boolean; onNext: () => void; /** After a set was taken back. */ onRemoved: () => void };

function Sets({ part, item, exercise, unit, best, goal, body, onWeigh, ask, all, done, userId, isLast, onNext, onRemoved }: SetsProps) {
  const { plan } = item;
  const total = setsOf(item).length;
  const lifts = item.kg !== null || item.pct !== null || Boolean(plan?.some((s) => s.by && !['rpe', 'rir', 'record'].includes(s.by))) || exercise?.measure !== 'reps';
  const log = useLog(userId);
  const taken = new Map(done.map((s) => [s.set_no, s]));
  const free = Array.from({ length: total }, (_, i) => i + 1).find((n) => !taken.has(n));
  /** The set being filled in. Tapping a finished one opens it again. */
  const [again, setAgain] = useState<number | null>(null);
  const current = again ?? free ?? null;
  /** What the person changed, in the unit they see. It is turned into kilograms when it is saved. */
  const [typed, setTyped] = useState<{ load?: number; reps?: number }>({});
  const load = typed.load ?? toUnit(startAt(current ?? total) ?? 20, unit);
  const latest = done.toSorted((a, b) => b.set_no - a.set_no)[0];
  const reps = typed.reps ?? (firstNumber(plan?.[(current ?? total) - 1]?.reps ?? item.reps) || latest?.reps || 5);
  const rest = useRest();

  /** The weight a set begins with, in kilograms. */
  function startAt(n: number): number | undefined {
    const planned = goal(n);
    const lifted = (some: (s: SetLog) => boolean) => done.filter((s) => s.kg !== null && some(s)).toSorted((a, b) => b.set_no - a.set_no)[0]?.kg ?? undefined;
    const before = () => all.filter((s) => s.exercise_id === item.exercise_id && s.kg && !s.test && s.day < part.day).toSorted((a, b) => b.day.localeCompare(a.day) || b.kg! - a.kg!)[0]?.kg ?? undefined;
    if (!plan) return lifted(() => true) ?? planned ?? before();
    if (planned !== null) return planned;
    const felt = (s: PlanSet | undefined) => s?.by === 'rpe' || s?.by === 'rir';
    // A set by feeling starts from one like it today or from the last time, not from the planned set before it.
    return felt(plan[n - 1]) ? (lifted((s) => felt(plan[s.set_no - 1])) ?? before() ?? lifted(() => true)) : (lifted(() => true) ?? before());
  }
  function save() {
    if (current === null) return onNext();
    if (rest.left && again === null) return rest.stop();
    log({ table: 'set_logs', kind: 'save', row: { workspace_id: part.workspace_id, part_id: part.id, user_id: userId, item_id: item.id, set_no: current, exercise_id: item.exercise_id, day: part.day, kg: lifts ? toKg(load, unit) : null, reps, planned_kg: !lifts ? null : again !== null ? (taken.get(again)?.planned_kg ?? null) : goal(current), done_at: new Date().toISOString() } });
    if (again === null && done.length + 1 < total) rest.start(item.rest ?? 90);
    leave();
  }
  /** A set with its own plan starts from that. Otherwise the last weight and reps stay. */
  function leave() {
    setAgain(null);
    setTyped(plan ? {} : { load, reps });
  }
  function open(n: number) {
    const s = taken.get(n);
    if (!s) return;
    rest.stop();
    setAgain(n);
    setTyped({ load: s.kg === null ? load : toUnit(s.kg, unit), reps: s.reps ?? reps });
  }
  function undo() {
    if (!latest) return;
    rest.stop();
    log({ table: 'set_logs', kind: 'remove', row: { ...latest } });
    onRemoved();
    leave();
  }
  const text = current === null ? (isLast ? 'Finish' : 'Next exercise') : again !== null ? `Change set ${again}` : rest.left ? `Rest ${clock(rest.left)}, tap to skip` : `Log set ${current}`;
  const list: SetListProps = { total, current, taken, lifts, unit, onOpen: open };
  return (
    <>
      <div className="between">
        {plan ? <About set={plan[(current ?? total) - 1]!} over={current === null} body={body} onWeigh={onWeigh} ask={ask} /> : <p className="muted">{prescribed(item, best, unit) || `${total} sets`}</p>}
        <button type="button" className="ic" aria-label="Undo the last set" disabled={!done.length} onClick={undo}><Icon name="again" /></button>
      </div>
      {plan ? <SetRows {...list} plan={plan} goal={goal} /> : <Tiles {...list} load={load} reps={reps} />}
      <div className="foot">
        {current !== null && (
          <>
            {lifts && <Stepper big label={UNIT_NAMES[unit]} unit={unit} value={load} onChange={(v) => setTyped((old) => ({ ...old, load: v }))} step={STEP[unit]} min={0} max={MOST[unit]} />}
            <Stepper big={!lifts} label="reps" unit={reps === 1 ? 'rep' : 'reps'} value={reps} onChange={(v) => setTyped((old) => ({ ...old, reps: Math.round(v) }))} step={1} min={0} max={1000} />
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

type SetListProps = { total: number; current: number | null; taken: Map<number, SetLog>; lifts: boolean; unit: Unit; onOpen: (set: number) => void };
const doneName = (n: number, s: SetLog, lifts: boolean, unit: Unit) => `Set ${n}, ${lifts ? `${weight(s.kg ?? 0, unit)}, ` : ''}${s.reps} reps, change it`;

/** Sets that are all the same, as bars. */
function Tiles({ total, current, taken, lifts, unit, load, reps, onOpen }: SetListProps & { load: number; reps: number }) {
  const top = Math.max(lifts ? load : reps, 1, ...[...taken.values()].map((s) => (lifts ? toUnit(s.kg ?? 0, unit) : (s.reps ?? 0))));
  return (
    <div className="tiles" style={{ '--n': total } as React.CSSProperties}>
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
        const s = taken.get(n);
        const now = n === current;
        const value = now ? (lifts ? load : reps) : s ? (lifts ? toUnit(s.kg ?? 0, unit) : s.reps) : null;
        return (
          <button key={n} type="button" className="tile" data-state={now ? 'now' : s ? 'done' : 'next'} disabled={!s} aria-label={s ? doneName(n, s, lifts, unit) : `Set ${n}`}
            style={{ height: `${value === null ? 34 : 34 + 66 * Math.max(0, 1 - ((top - value) / top) * 2.5)}%` }} onClick={() => onOpen(n)}>
            <b>{value}</b>
            <small>{s && lifts && !now ? `× ${s.reps}` : n}</small>
          </button>
        );
      })}
    </div>
  );
}

/** Sets with their own weights, one under the other. */
function SetRows({ plan, current, taken, lifts, unit, goal, onOpen }: SetListProps & { plan: PlanSet[]; goal: (set: number) => number | null }) {
  const now = useRef<HTMLLIElement>(null);
  useEffect(() => { now.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }, [current]);
  return (
    <ol className="set-rows" aria-label="Sets">
      {plan.map((p, i) => {
        const n = i + 1;
        const s = n === current ? undefined : taken.get(n);
        const planned = goal(n);
        const inside = (
          <>
            <b>{p.warm ? 'Warm-up' : `Set ${n}`}</b>
            <span>{s ? amountOfSet({ reps: String(s.reps) }) : amountOfSet(p)}</span>
            <b>{s ? lifts && weight(s.kg ?? 0, unit) : planned !== null ? weight(planned, unit) : loadText(p)}</b>
            {s && <Icon name="check" size={20} />}
          </>
        );
        return (
          // oxlint-disable-next-line react/no-array-index-key -- sets have no name of their own, only a place
          <li key={i} ref={n === current ? now : undefined} aria-current={n === current ? 'step' : undefined} data-state={n === current ? 'now' : s ? 'done' : 'next'}>
            {s ? <button type="button" aria-label={doneName(n, s, lifts, unit)} onClick={() => onOpen(n)}>{inside}</button> : <div>{inside}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** Where the weight of the next set comes from, or what is missing to know it. */
function About({ set, over, body, onWeigh, ask }: { set: PlanSet; over: boolean; ask: ReactNode } & Pick<Props, 'body' | 'onWeigh'>) {
  if (over) return <p className="muted">All sets are done</p>;
  if (set.by === 'record' && ask) return ask;
  if (set.by === 'body' && body === null) return <button type="button" className="see small" onClick={onWeigh}>Add your body weight to see the weight</button>;
  return <p className="muted">{shareOfSet(set) || effortHint(set) || (set.load === null ? 'No weight is set' : 'The planned weight')}</p>;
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
