import { useState } from 'react';
import { formatOf } from '../../lib/format.ts';
import { ALL, betterOf, canRank, hasTwoWays, MOST_ALSO, SCORE_NAMES, usualScore, withAlso, withScore, type Better, type Kind } from '../../lib/scores.ts';
import type { PartDraft, Score } from '../../lib/workout.ts';
import { PageDone } from '../../ui/PagedSheet.tsx';
import { Segment } from '../../ui/Segment.tsx';
import { useMember } from '../Shell.tsx';
import type { Change } from './Settings.tsx';

type KindsProps<T extends string> = { label: string; /** The first ones always show, the others after More. */ first: readonly T[]; rest: readonly T[]; names: Record<T, string>; isOn: (kind: T) => boolean; /** True when no other one can be chosen. */ full?: boolean; onPick: (kind: T) => void };
/** Kinds of scores to choose from. */
export function Kinds<T extends string>({ label, first, rest, names, isOn, full = false, onPick }: KindsProps<T>) {
  const [all, setAll] = useState(() => rest.some(isOn));
  return (
    <div className="field" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      <div className="wrap">
        {(all ? [...first, ...rest] : first).map((k) => <button key={k} type="button" className="chip" aria-pressed={isOn(k)} disabled={full && !isOn(k)} onClick={() => onPick(k)}>{names[k]}</button>)}
        <button type="button" className="chip" aria-expanded={all} aria-label={`${all ? 'Fewer' : 'More'} for: ${label}`} onClick={() => setAll(!all)}>{all ? 'Fewer' : 'More'}</button>
      </div>
    </div>
  );
}

const MAIN: Score[] = ['time', 'rounds', 'weight', 'reps', 'calories', 'meters', 'done'];
const BESIDE: Kind[] = ['calories', 'heart_rate', 'feel'];
const WAYS: { value: Better; name: string }[] = [{ value: 'more', name: 'More is better' }, { value: 'less', name: 'Less is better' }];

/** What people log for the whole section. */
export function ScorePage({ value, onChange }: { value: PartDraft; onChange: Change }) {
  const { settings } = useMember();
  /** How it ran before. A time makes sets run for time, and another score brings them back. */
  const [format] = useState(() => formatOf(value));
  const usual = usualScore(value, settings, format);
  const { score } = value;
  const asked = value.also ?? [];
  const about = [
    score === usual ? 'The usual score for this workout.' : `The usual score for this workout is ${SCORE_NAMES[usual].toLowerCase()}.`,
    !format && score === 'time' ? 'It runs for time now.' : '',
    canRank(score) ? (hasTwoWays(score) ? '' : 'More is better.') : score === 'done' ? '' : 'It has no ranking.',
  ];
  return (
    <div className="stack">
      <Kinds label="What counts" first={MAIN} rest={ALL.filter((k) => !MAIN.includes(k))} names={SCORE_NAMES} isOn={(k) => k === score} onPick={(k) => { if (k !== score) onChange((old) => ({ ...withScore(old, k), format })); }} />
      <p className="muted detail" aria-live="polite">{about.filter(Boolean).join(' ')}</p>
      {hasTwoWays(score) && <Segment label="What is better" options={WAYS} value={betterOf(value)} onChange={(better) => onChange((old) => ({ ...old, better: better === betterOf({ score: old.score }) ? null : better }))} />}
      <Kinds key={score} label="Also ask for" first={BESIDE.filter((k) => k !== score)} rest={ALL.filter((k) => k !== score && !BESIDE.includes(k))} names={SCORE_NAMES} isOn={(k) => asked.includes(k)} full={asked.length >= MOST_ALSO} onPick={(k) => onChange((old) => withAlso(old, k, !old.also?.includes(k)))} />
      <p className="muted detail">Up to four. Only what counts is ranked.</p>
      <PageDone />
    </div>
  );
}
