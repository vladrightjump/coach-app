import { useMemo, useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayMonth } from '../lib/days.ts';
import { changeText, goalOf, lineOf, testsOf, valueText } from '../lib/test.ts';
import { bestOf, useRows, useWholeTests } from '../lib/training.ts';
import { toUnit, weight, type Unit } from '../lib/units.ts';
import { history, resultText, type Top } from '../lib/workout.ts';
import { Corner } from '../ui/Corner.tsx';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Roll } from '../ui/Roll.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { BestSheet } from './Best.tsx';
import { useMember } from './Shell.tsx';

const BARS = 8;

/** Every lift someone logged, the latest first. */
export function useLifts(userId: string) {
  const me = useMember();
  const library = useLibrary(me.workspaceId);
  const sets = useRows('set_logs', me.userId, me.workspaceId, { user: userId });
  const lifts = useMemo(() => {
    const byId = new Map((library.data ?? []).map((e) => [e.id, e]));
    const ids = [...new Set((sets.data ?? []).map((s) => s.exercise_id))];
    return ids
      .map((id) => ({ id, exercise: byId.get(id), days: history(sets.data ?? [], id) }))
      .filter((l) => l.exercise && l.days.length)
      .sort((a, b) => b.days.at(-1)!.day.localeCompare(a.days.at(-1)!.day) || b.days.length - a.days.length);
  }, [sets.data, library.data]);
  return { lifts, isPending: sets.isPending || library.isPending, isPaused: [sets, library].some((q) => q.isPending && q.fetchStatus === 'paused'), isError: (sets.isError && !sets.data) || (library.isError && !library.data), refetch: () => { void sets.refetch(); void library.refetch(); } };
}

/** Lifts over time. With `plan`, a line shows the weight the plan asked for. */
export function Lifts({ userId, plan = false }: { userId: string; plan?: boolean }) {
  const me = useMember();
  const { lifts, isPending, isPaused, isError, refetch } = useLifts(userId);
  const [open, setOpen] = useState<string | null>(null);
  if (isError) return <Failed retry={refetch} />;
  if (isPaused) return <p className="muted">These show up when you're online again.</p>;
  if (isPending) return <Loading />;
  const openId = open ?? lifts[0]?.id;
  if (!lifts.length) return <p className="muted">{userId === me.userId ? 'Log your sets and your lifts will show up here.' : 'Nothing logged yet.'}</p>;
  return (
    <div className="pile">
      {lifts.map((l) => <Lift key={l.id} name={l.exercise!.name} kind={l.exercise!.kind} days={l.days} plan={plan} unit={me.settings.unit} open={l.id === openId} onOpen={() => setOpen(l.id === openId ? 'none' : l.id)} />)}
    </div>
  );
}

/** The latest result of every test and how it changed. Nothing until there is one. */
export function Tests({ userId }: { userId: string }) {
  const me = useMember();
  const library = useLibrary(me.workspaceId);
  const sets = useRows('set_logs', me.userId, me.workspaceId, { user: userId });
  const whole = useWholeTests(me.workspaceId, userId);
  const { unit } = me.settings;
  const names = new Map((library.data ?? []).map((e) => [e.id, e.name]));
  const rows = testsOf(sets.data ?? []).flatMap(({ exerciseId, key, results }) => {
    const name = names.get(exerciseId);
    const [now, before] = [results.at(-1)!, results.at(-2)];
    const goal = goalOf(key);
    return name ? [{ id: `${exerciseId}|${key}`, name, line: lineOf(key, unit), value: valueText(goal, now.value, unit), day: now.day, change: before && changeText(goal, now.value, before.value, unit) }] : [];
  });
  // A test done as one workout, such as the one of HYROX, is compared by its name.
  for (const name of new Set(whole.data?.map((l) => l.name))) {
    const [now, before] = whole.data!.filter((l) => l.name === name);
    if (now) rows.push({ id: name, name, line: now.seconds ? 'For time' : 'AMRAP', value: resultText(now), day: now.day, change: now.seconds && before?.seconds ? changeText('time', now.seconds, before.seconds, unit) : before && `${resultText(before)} last time` });
  }
  if (!rows.length) return null;
  return (
    <section className="tests" aria-label="Tests">
      <h2 className="sub">Tests</h2>
      <ul className="card test">
        {rows.toSorted((a, b) => b.day.localeCompare(a.day)).map((r) => (
          <li key={r.id}>
            <span><b>{r.name}</b><span className="muted detail">{r.line}, {dayMonth(r.day)}</span></span>
            <span><b>{r.value}</b>{r.change && <span className="muted detail">{r.change}</span>}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Percentages in the plan use these. */
export function BestLifts({ userId }: { userId: string }) {
  const me = useMember();
  const library = useLibrary(me.workspaceId);
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: userId });
  const [lift, setLift] = useState<{ id: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const best = bestOf(bests.data, userId);
  const names = useMemo(() => new Map((library.data ?? []).map((e) => [e.id, e.name])), [library.data]);
  return (
    <>
      <p className="muted detail">{userId === me.userId && me.role === 'client' ? `${me.coach}'s percentages use these.` : 'Percentages in the plan use these.'}</p>
      <ul className="best">
        {[...best].map(([id, kg]) => {
          const name = names.get(id);
          return name && <li key={id}><button type="button" onClick={() => setLift({ id, name })}><span>{name}</span><b>{weight(kg, me.settings.unit)}</b><Icon name="right" size={20} /></button></li>;
        })}
      </ul>
      {adding
        ? <ExerciseSearch library={(library.data ?? []).filter((e) => e.measure === 'weight_reps')} label="Which lift?" onPick={(e) => { setAdding(false); setLift(e); }} />
        : <button type="button" className="btn quiet" onClick={() => setAdding(true)}><Icon name="plus" size={20} />Add a lift</button>}
      {lift && <BestSheet ws={me.workspaceId} me={me.userId} userId={userId} exercise={lift} start={best.get(lift.id)} onClose={() => setLift(null)} />}
    </>
  );
}

function Lift({ name, kind, days, plan, unit: kgOrLb, open, onOpen }: { name: string; kind: string; days: Top[]; plan: boolean; unit: Unit; open: boolean; onOpen: () => void }) {
  const shown = days.slice(-BARS);
  const [picked, setPicked] = useState<number | null>(null);
  const weighted = days.some((d) => d.kg > 0);
  const value = (d: Top) => (weighted ? toUnit(d.kg, kgOrLb) : d.reps);
  const goal = (d: Top) => (plan && weighted && d.planned ? toUnit(d.planned, kgOrLb) : null);
  const unit = weighted ? kgOrLb : 'reps';
  const at = picked !== null && picked < shown.length ? picked : shown.length - 1;
  const now = shown[at]!;
  const change = Math.round((value(days.at(-1)!) - value(days[0]!)) * 100) / 100;
  const every = shown.flatMap((d) => [value(d), goal(d) ?? value(d)]);
  const [low, high] = [Math.min(...every), Math.max(...every)];
  const height = (v: number) => `${high === low ? 70 : 28 + 72 * ((v - low) / (high - low))}%`;
  return (
    <section className={`card ${kind}`}>
      <button type="button" className="card-top" aria-expanded={open} onClick={onOpen}>
        <b>{name}</b>
        <span className="muted detail">{days.length > 1 && change ? `${Math.abs(change)} ${unit} ${change > 0 ? 'up' : 'down'}` : `${value(days.at(-1)!)} ${unit}`}</span>
      </button>
      <div className="fold" data-open={open} inert={!open}>
        <div>
          <div className="card-body">
            <p className="kg huge"><Roll value={value(now)} /><small>{unit}</small></p>
            <p className="muted detail">{dayMonth(now.day)}{weighted && `, ${now.reps} ${now.reps === 1 ? 'rep' : 'reps'}`}{goal(now) !== null && `, planned ${goal(now)} ${unit}`}</p>
            <div className="bars">
              {shown.map((d, i) => (
                <button key={d.day} type="button" aria-pressed={i === at} aria-label={`${dayMonth(d.day)}, ${value(d)} ${unit}${goal(d) !== null ? `, planned ${goal(d)}` : ''}`} onClick={() => setPicked(i)}>
                  <span style={{ height: height(value(d)), '--i': i } as React.CSSProperties} />
                  {goal(d) !== null && <i style={{ bottom: height(goal(d)!) }} />}
                </button>
              ))}
            </div>
            {plan && shown.some((d) => goal(d) !== null) && <p className="muted detail">The line is the plan.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Progress() {
  const me = useMember();
  return (
    <div className="narrow">
      <div className="head"><h1>Progress</h1><Corner /></div>
      <Tests userId={me.userId} />
      <Lifts userId={me.userId} />
    </div>
  );
}
