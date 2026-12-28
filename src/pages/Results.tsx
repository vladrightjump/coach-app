import { useMemo, useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayMonth } from '../lib/days.ts';
import { bestOf, useRows } from '../lib/training.ts';
import { history } from '../lib/workout.ts';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Roll } from '../ui/Roll.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { BestSheet } from './Best.tsx';
import { useMember } from './Shell.tsx';

const BARS = 8;

/** Lifts over time and best lifts of one person. For themselves and for their coach. */
export function Results({ userId }: { userId: string }) {
  const me = useMember();
  const library = useLibrary(me.workspaceId);
  const sets = useRows('set_logs', me.userId, me.workspaceId, { user: userId });
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: userId });
  const [open, setOpen] = useState<string | null>(null);
  const [lift, setLift] = useState<{ id: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const byId = useMemo(() => new Map((library.data ?? []).map((e) => [e.id, e])), [library.data]);
  const best = bestOf(bests.data, userId);
  const lifts = useMemo(() => {
    const ids = [...new Set((sets.data ?? []).map((s) => s.exercise_id))];
    return ids
      .map((id) => ({ id, exercise: byId.get(id), days: history(sets.data ?? [], id) }))
      .filter((l) => l.exercise && l.days.length)
      .sort((a, b) => b.days.at(-1)!.day.localeCompare(a.days.at(-1)!.day) || b.days.length - a.days.length);
  }, [sets.data, byId]);

  if (sets.isError || library.isError) return <Failed retry={() => { void sets.refetch(); void library.refetch(); }} />;
  if (sets.isPending || library.isPending) return <Loading />;
  const openId = open ?? lifts[0]?.id;
  return (
    <div className="results">
      <section>
        <h2 className="sub">Lifts</h2>
        {lifts.length ? (
          <div className="pile">
            {lifts.map((l) => <Lift key={l.id} name={l.exercise!.name} kind={l.exercise!.kind} days={l.days} open={l.id === openId} onOpen={() => setOpen(l.id === openId ? 'none' : l.id)} />)}
          </div>
        ) : <p className="muted">{userId === me.userId ? 'Log your sets and your lifts will show up here.' : 'Nothing logged yet.'}</p>}
      </section>
      <section>
        <h2 className="sub">Best lifts</h2>
        <p className="muted detail">Percentages in the plan use these.</p>
        <ul className="best">
          {[...best].map(([id, kg]) => {
            const name = byId.get(id)?.name;
            return name && <li key={id}><button type="button" onClick={() => setLift({ id, name })}><span>{name}</span><b>{kg} kg</b><Icon name="right" size={20} /></button></li>;
          })}
        </ul>
        {adding
          ? <ExerciseSearch library={(library.data ?? []).filter((e) => e.measure === 'weight_reps')} label="Which lift?" onPick={(e) => { setAdding(false); setLift(e); }} />
          : <button type="button" className="btn quiet" onClick={() => setAdding(true)}><Icon name="plus" size={20} />Add a lift</button>}
      </section>
      {lift && <BestSheet ws={me.workspaceId} me={me.userId} userId={userId} exercise={lift} start={best.get(lift.id)} onClose={() => setLift(null)} />}
    </div>
  );
}

function Lift({ name, kind, days, open, onOpen }: { name: string; kind: string; days: ReturnType<typeof history>; open: boolean; onOpen: () => void }) {
  const shown = days.slice(-BARS);
  const [picked, setPicked] = useState<number | null>(null);
  const weighted = days.some((d) => d.kg > 0);
  const value = (d: (typeof days)[number]) => (weighted ? d.kg : d.reps);
  const unit = weighted ? 'kg' : 'reps';
  const at = picked !== null && picked < shown.length ? picked : shown.length - 1;
  const now = shown[at]!;
  const change = value(days.at(-1)!) - value(days[0]!);
  const [low, high] = [Math.min(...shown.map(value)), Math.max(...shown.map(value))];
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
            <p className="muted detail">{dayMonth(now.day)}{weighted && `, ${now.reps} reps`}</p>
            <div className="bars">
              {shown.map((d, i) => (
                <button key={d.day} type="button" aria-pressed={i === at} aria-label={`${dayMonth(d.day)}, ${value(d)} ${unit}`} onClick={() => setPicked(i)}>
                  <span style={{ height: `${high === low ? 70 : 28 + 72 * ((value(d) - low) / (high - low))}%` }} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Progress() {
  const me = useMember();
  return (
    <>
      <div className="head"><h1>Progress</h1></div>
      <Results userId={me.userId} />
    </>
  );
}
