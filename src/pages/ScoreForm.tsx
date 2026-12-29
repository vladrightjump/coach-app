import { useEffect, useState } from 'react';
import { formatOf } from '../lib/format.ts';
import { useLastScore, useSaveScore } from '../lib/ranking.ts';
import { answersOf, asksOf, fromTexts, loggedText, mainOf, SCORES, scoreText, textsOf, wasStopped, yourScore, type Kind, type Value } from '../lib/scores.ts';
import { MOST, STEP, toUnit, UNIT_NAMES, type Unit } from '../lib/units.ts';
import { MAIN } from '../lib/versions.ts';
import { clock, FEEL, type Part, type PartLog } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { digits, TimeBox } from '../ui/TimeForm.tsx';
import './score.css';

type Typed = Partial<Record<Kind, string[]>>;
type Props = { part: Part; /** What they saved before. */ result: PartLog | null; me: string; unit: Unit; /** The id of the version they do. */ version?: string; onSaved: () => void; /** Whether something was changed and isn't saved yet. */ onTyped?: (is: boolean) => void };

/** Everything a section asks for, the main score first. It starts from the last time, so most people only change a digit or two. */
export function ScoreForm({ part, result, me, unit, version = MAIN, onSaved, onTyped }: Props) {
  const saveScore = useSaveScore(me);
  const last = useLastScore(me, part, version).data ?? null;
  const cap = part.score === 'time' ? (formatOf(part)?.cap ?? null) : null;
  const wasOut = part.score === 'time' && result !== null && wasStopped(result);
  const [out, setOut] = useState(wasOut);
  const [typed, setTyped] = useState<Typed>({});
  const changed = out !== wasOut || Object.keys(typed).length > 0;
  useEffect(() => { onTyped?.(changed); return () => onTyped?.(false); }, [changed, onTyped]);
  const main = out ? 'rounds' : part.score === 'done' ? null : part.score;
  const saved = answersOf(part, result);
  const old = result && mainOf(result);
  const before = last && mainOf(last);
  /** What was typed, or else what was saved, or for the main score the last time. */
  const texts = (k: Kind) => typed[k] ?? textsOf(k, saved[k] ?? (k === main && !old && before?.kind === k ? before.value : undefined), unit);
  const type = (k: Kind) => (next: string[]) => setTyped((t) => ({ ...t, [k]: next }));
  const others = asksOf(part).filter((k) => k !== part.score && k !== main);
  const answers = new Map([...(main ? [main] : []), ...others].map((k) => [k, fromTexts(k, texts(k), unit)]));
  const value = main ? answers.get(main) : undefined;
  // Nothing was counted yet, so there is nothing to save.
  const ready = !main || (value !== null && value !== undefined && (value !== 0 || main === 'time'));
  const wrong = [...answers].filter(([, v]) => v === null).map(([k]) => k);
  const says = main && ready && main !== 'words' && main !== 'feel' ? scoreText(main, value!, unit) : '';
  const beside = wrong.filter((k) => k !== main);
  /** Without the main score the section is only done, with whatever else was filled in. */
  function save(whole = true) {
    if (whole ? !ready || wrong.length : beside.length) return;
    saveScore(part, Object.fromEntries([...answers].filter(([k, v]) => v !== undefined && (whole || k !== main))) as Partial<Record<Kind, Value>>, whole && out, version, result);
    onSaved();
  }
  return (
    <form className="scoring" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {main && <Main kind={main} texts={texts(main)} unit={unit} wrong={wrong.includes(main)} onType={type(main)} />}
      {old && old.kind !== main && !(old.kind === 'time' && out) && !(old.kind === 'rounds' && wasOut) ? <p className="muted detail last">You saved {loggedText(result, unit)} before. Saving again replaces it.</p>
        : last ? <p className="muted detail last">Last time {loggedText(last, unit)}</p> : main === 'time' && <p className="muted detail last">Minutes and seconds</p>}
      {(cap !== null || wasOut) && (
        <>
          <button type="button" className="ran-out" role="checkbox" aria-checked={out} onClick={() => setOut(!out)}><span className="check"><Icon name="check" size={16} /></span>I ran out of time</button>
          <p className="muted detail">{!out ? `The limit is ${cap} ${cap === 1 ? 'minute' : 'minutes'}.` : `${cap ? `Stopped at ${clock(cap * 60)}. ` : ''}${part.user_id ? 'Say how far you got.' : 'You come after everyone who finished.'}`}</p>
        </>
      )}
      {others.map((k) => <Other key={k} kind={k} texts={texts(k)} unit={unit} wrong={wrong.includes(k)} onType={type(k)} />)}
      <div className="foot">
        <button className="btn wide tall" disabled={!ready || wrong.length > 0}>{!main ? 'Mark as done' : says ? `Save ${says}` : ready ? 'Save' : `Save your ${yourScore(main)}`}</button>
        {main && !old && <button type="button" className="see small without" disabled={beside.length > 0} onClick={() => save(false)}>Finish without it</button>}
      </div>
    </form>
  );
}

type BoxProps = { kind: Kind; texts: string[]; unit: Unit; wrong: boolean; onType: (texts: string[]) => void };
const nameOf = (kind: Kind) => (kind === 'words' ? 'In your words' : SCORES[kind].name);
const unitOf = (kind: Kind, unit: Unit) => (kind === 'weight' ? unit : SCORES[kind].unit);
/** Halves and kilograms with a comma, whole numbers for the rest. */
const clean = (kind: Kind, text: string) => (kind === 'weight' || kind === 'centimeters' ? text.replace(/[^\d.,]/g, '').slice(0, 7) : digits(text, 6));

/** The score that counts, large. */
function Main({ kind, texts, unit, wrong, onType }: BoxProps) {
  const [a = '', b = ''] = texts;
  if (kind === 'time') return <><TimeBox min={a} sec={b} onChange={({ min, sec }) => onType([min, sec])} />{Number(b) > 59 && <Wrong kind={kind} unit={unit} />}</>;
  if (kind === 'feel' || kind === 'words') return <Other kind={kind} texts={texts} unit={unit} wrong={wrong} onType={onType} />;
  if (kind === 'rounds') return (
    <div className="two">
      <label><input aria-label="full rounds" inputMode="numeric" autoComplete="off" placeholder="0" value={a} onFocus={(e) => e.target.select()} onChange={(e) => onType([digits(e.target.value, 4), b])} /><span>rounds</span></label>
      <label><input aria-label="extra reps" inputMode="numeric" autoComplete="off" placeholder="0" value={b} onFocus={(e) => e.target.select()} onChange={(e) => onType([a, digits(e.target.value, 5)])} /><span>reps</span></label>
    </div>
  );
  const { name, step, max } = SCORES[kind];
  const pounds = kind === 'weight';
  return (
    <>
      <b>{name}</b>
      <Stepper big label={pounds ? UNIT_NAMES[unit] : name.toLowerCase()} unit={unitOf(kind, unit)} value={Number(a.replace(',', '.')) || 0} step={pounds ? STEP[unit] : step} min={0} max={pounds ? MOST[unit] : max} onChange={(v) => onType([String(pounds || kind === 'centimeters' ? v : Math.round(v))])} />
      {wrong && Number(a) > 0 && <Wrong kind={kind} unit={unit} />}
    </>
  );
}

/** What is asked beside it, one line each. */
function Other({ kind, texts, unit, wrong, onType }: BoxProps) {
  const [a = '', b = ''] = texts;
  const name = nameOf(kind);
  if (kind === 'feel') return (
    <div className="field" role="group" aria-label={name}><span aria-hidden="true">{name}</span>
      <div className="feels">{FEEL.map((w, i) => <button key={w} type="button" aria-pressed={a === String(i + 1)} onClick={() => onType([a === String(i + 1) ? '' : String(i + 1)])}><b>{i + 1}</b><span>{w}</span></button>)}</div>
    </div>
  );
  if (kind === 'words') return <label className="field">{name}<textarea className="in" value={a} maxLength={2000} rows={3} onChange={(e) => onType([e.target.value])} /></label>;
  const box = (label: string, value: string, set: (v: string) => void, after: string, empty?: string) => (
    <><input aria-label={label} aria-invalid={wrong || undefined} inputMode={kind === 'weight' || kind === 'centimeters' ? 'decimal' : 'numeric'} autoComplete="off" value={value} placeholder={empty} onFocus={(e) => e.target.select()} onChange={(e) => set(clean(kind, e.target.value))} />{after && <small>{after}</small>}</>
  );
  return (
    <div className="beside-score" role="group" aria-label={name}>
      <b aria-hidden="true">{name}</b>
      <div className="amount-box">
        {kind === 'time' ? <>{box('Minutes', a, (v) => onType([v, b]), ':', '0')}{box('Seconds', b, (v) => onType([a, v]), '', '00')}</>
          : kind === 'rounds' ? <>{box('Rounds', a, (v) => onType([v, b]), '+', '0')}{box('Extra reps', b, (v) => onType([a, v]), 'reps', '0')}</>
          : box(name, a, (v) => onType([v]), unitOf(kind, unit))}
      </div>
      {wrong && <Wrong kind={kind} unit={unit} />}
    </div>
  );
}

function Wrong({ kind, unit }: Pick<BoxProps, 'kind' | 'unit'>) {
  const { min, max } = SCORES[kind];
  return <p className="alert detail" role="alert">{kind === 'time' ? 'Use minutes and seconds, such as 4:30.' : `Use a number from ${min} to ${kind === 'weight' ? toUnit(max, unit) : max}.`}</p>;
}
