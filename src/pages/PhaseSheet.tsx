import { useState } from 'react';
import { useTeams } from '../lib/data.ts';
import { addDays, dayMonth, isDay, monday, today, weekday } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { usePhaseActions, usePhases } from '../lib/phaseHooks.ts';
import { lastDayOf, lengthOf, LONGEST_WORD, MOST_WORDS, nextFirst, overlaps, phaseLine, phaseOn, sayPhase, wordsOf, type Phase } from '../lib/phases.ts';
import type { Target } from '../lib/spread.ts';
import { newId } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { PagedSheet, usePages } from '../ui/PagedSheet.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { digits } from '../ui/TimeForm.tsx';
import { useToast } from '../ui/Toast.tsx';
import './plan/phase.css';
import { useMember } from './Shell.tsx';

const NAMES = ['Base', 'Build', 'Peak', 'Taper', 'Recovery'];
const WEEK = Array.from({ length: 7 }, (_, i) => weekday(addDays(monday(today()), i)));

type Props = { to: Target; /** The name of the team or person. Nothing for everyone. */ name?: string; /** A day of the shown week. */ day: string; onClose: () => void };
/** What the weeks of a team or a person are for, such as four weeks of "Build". */
export function PhaseSheet({ to, name, day, onClose }: Props) {
  const me = useMember();
  const phases = usePhases(me);
  const teams = useTeams(me.workspaceId);
  const failed = [phases, teams].filter((q) => q.isError && !q.data);
  const ready = name && phases.data && teams.data;
  const theirs = (phases.data ?? []).filter((p) => p.user_id === to.user_id && p.team_id === to.team_id);
  const pages = ready ? Object.fromEntries([['new', 'New phase', null] as const, ...theirs.map((p) => [p.id, p.name, p] as const)].map(([id, title, phase]) => [id, { title, content: <Form to={to} all={theirs} phase={phase} day={day} /> }])) : {};
  return (
    <PagedSheet title="Training phases" pages={pages} guard onClose={onClose}>
      {!name ? <p className="muted">A phase is for a team or for one person, because not everyone trains for the same thing. Pick a team or a person above the plan first.</p>
        : failed.length ? <Failed retry={() => failed.forEach((q) => void q.refetch())} />
        : !ready ? <Loading />
        : <List all={theirs} name={name} shared={to.user_id ? phaseOn(phases.data!.filter((p) => p.team_id), to, day, teams.data) : null} day={day} />}
    </PagedSheet>
  );
}

function List({ all, name, shared, day }: { all: Phase[]; name: string; /** What the team of a person is in. */ shared: Phase | null; day: string }) {
  const { open } = usePages();
  const over = all.filter((p) => p.last_day < today()).reverse();
  const rows = (phases: Phase[]) => phases.map((p) => (
    <button key={p.id} type="button" className="row" data-page={p.id} onClick={() => open(p.id)}><span><b>{p.name}</b><span className="muted detail">{sayPhase(p)}</span></span><Icon name="right" size={18} /></button>
  ));
  return (
    <div className="stack">
      <p className="muted detail">{all.length ? `For ${name}.` : `Say what the next weeks of ${name} are for. It shows above the plan, and people see its name.`}{shared && ` The team is in ${phaseLine(shared, day)}. A phase of ${name} shows in its place.`}</p>
      {all.length > 0 && <div className="phase-list">{rows(all.filter((p) => !over.includes(p)))}{over.length > 0 && <h3>Before</h3>}{rows(over)}</div>}
      <button type="button" className="btn wide" data-page="new" onClick={() => open('new')}><Icon name="plus" size={20} />Add a phase</button>
    </div>
  );
}

function Form({ to, all, phase, day }: { to: Target; all: Phase[]; phase: Phase | null; day: string }) {
  const me = useMember();
  const toast = useToast();
  const { back } = usePages();
  const close = useClose();
  const { save, remove } = usePhaseActions(me.workspaceId);
  const [id] = useState(() => phase?.id ?? newId());
  const [name, setName] = useState(phase?.name ?? '');
  const [start] = useState(() => phase?.first_day ?? nextFirst(all, day));
  const [first, setFirst] = useState(start);
  const [weeks, setWeeks] = useState(phase ? lengthOf(phase) : 4);
  const [load, setLoad] = useState(phase?.weekly_load ? String(phase.weekly_load) : '');
  const [focus, setFocus] = useState(() => WEEK.map((_, i) => phase?.focus[i + 1]?.join(', ') ?? ''));
  const last = isDay(first) && first >= '2020' ? lastDayOf(first, weeks) : null;
  const words = focus.map(wordsOf);
  const next: Phase | null = last === null ? null : { id, user_id: to.user_id, team_id: to.team_id, name: name.trim(), first_day: first, last_day: last, weekly_load: Number(load) || null, focus: Object.fromEntries(words.flatMap((w, i) => (w.length ? [[i + 1, w]] : []))) };
  const other = next && overlaps(all, next);
  const wrong = words.findIndex((w) => w.length > MOST_WORDS || w.some((x) => x.length > LONGEST_WORD));
  const problem = other ? `${other.name} is on from ${dayMonth(other.first_day)} to ${dayMonth(other.last_day)}, so these days are taken. Pick other days, or change ${other.name} first.`
    : wrong >= 0 ? `${WEEK[wrong]} can have up to ${MOST_WORDS} words with commas between them, each with up to ${LONGEST_WORD} letters.` : '';
  const error = save.error ?? remove.error;
  const busy = save.isPending || remove.isPending;

  function keep() {
    if (!next || problem || busy) return;
    remove.reset();
    save.mutate(next, { onSuccess: back });
  }
  /** The page is gone when the list is read again, so the promise carries the answer. */
  async function drop(old: Phase) {
    save.reset();
    try {
      await remove.mutateAsync(old.id);
    } catch {
      return; // The page says why.
    }
    // Undo stands outside the sheet, where nothing can be tapped while it is open.
    close();
    toast({ text: `${old.name} deleted`, undo: () => void save.mutateAsync(old).catch((e: unknown) => toast({ text: explain(e) })) });
  }
  return (
    <form className="phase-form" onSubmit={(e) => { e.preventDefault(); keep(); }}>
      <label className="field">Name<input className="in" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} pattern=".*\S.*" autoComplete="off" autoCapitalize="sentences" placeholder="Build" /></label>
      <div className="chips phase-names" role="group" aria-label="Names to pick from">{NAMES.map((n) => <button key={n} type="button" className="chip" aria-pressed={name.trim() === n} onClick={() => setName(n)}>{n}</button>)}</div>
      <label className="field">First day<input type="date" className="in" defaultValue={start} min="2020-01-01" max="2099-12-31" required onChange={(e) => setFirst(e.target.value)} /></label>
      <div className="between"><b>Weeks</b><Stepper label="weeks" value={weeks} onChange={(n) => setWeeks(Math.round(n))} step={1} min={1} max={52} /></div>
      {last && <p className="muted detail" aria-live="polite">The last day is {weekday(last)} {dayMonth(last)}.</p>}
      <label className="field">Load to aim for<small>Effort times minutes, for a whole week. Only coaches see it. Leave it empty if there is none.</small><input className="in" inputMode="numeric" value={load} onChange={(e) => setLoad(digits(e.target.value, 5))} autoComplete="off" placeholder="1500" /></label>
      <fieldset className="plain field"><legend>What each day is for</legend>
        <small>Up to {MOST_WORDS} words, with commas between them. People see them on that day.</small>
        <div className="focus-days">{WEEK.map((d, i) => <label key={d}>{d}<input className="in" value={focus[i]} onChange={(e) => setFocus(focus.with(i, e.target.value))} autoComplete="off" autoCapitalize="none" placeholder={i === 0 ? 'strength, core' : undefined} /></label>)}</div>
      </fieldset>
      {phase && <button type="button" className="btn quiet wide alert" disabled={busy} onClick={() => void drop(phase)}><Icon name="trash" size={18} />{remove.isPending ? 'Deleting' : 'Delete the phase'}</button>}
      <div className="pinned stack">
        {(problem || error) && <p className="alert detail" role="alert">{problem || explain(error)}</p>}
        <button className="btn wide" disabled={busy || Boolean(problem)}>{save.isPending ? 'Saving' : 'Save the phase'}</button>
      </div>
    </form>
  );
}
