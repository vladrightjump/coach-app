import { useMemo, useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayMonth } from '../lib/days.ts';
import { bestOf, useRows } from '../lib/training.ts';
import { toUnit, weight, type Unit } from '../lib/units.ts';
import { history, type Top } from '../lib/workout.ts';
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
  return { lifts, isPending: sets.isPending || library.isPending, isError: (sets.isError && !sets.data) || (library.isError && !library.data), refetch: () => { void sets.refetch(); void library.refetch(); } };
}

/** Lifts over time. With `plan`, a line shows the weight the plan asked for. */
export function Lifts({ userId, plan = false }: { userId: string; plan?: boolean }) {
  const me = useMember();
  const { lifts, isPending, isError, refetch } = useLifts(userId);
  const [open, setOpen] = useState<string | null>(null);
  if (isError) return <Failed retry={refetch} />;
  if (isPending) return <Loading />;
  const openId = open ?? lifts[0]?.id;
  if (!lifts.length) return <p className="muted">{userId === me.userId ? 'Log your sets and your lifts will show up here.' : 'Nothing logged yet.'}</p>;
  return (
    <div className="pile">
      {lifts.map((l) => <Lift key={l.id} name={l.exercise!.name} kind={l.exercise!.kind} days={l.days} plan={plan} unit={me.settings.unit} open={l.id === openId} onOpen={() => setOpen(l.id === openId ? 'none' : l.id)} />)}
    </div>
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
            <p className="muted detail">{dayMonth(now.day)}{weighted && `, ${now.reps} reps`}{goal(now) !== null && `, planned ${goal(now)} ${unit}`}</p>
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
      <Lifts userId={me.userId} />
    </div>
  );
}
