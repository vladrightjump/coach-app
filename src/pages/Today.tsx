import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { useLibrary, useTeams } from '../lib/data.ts';
import { addDays, today, weekday, weekName, weekOf } from '../lib/days.ts';
import { markOf } from '../lib/format.ts';
import { outboxFor } from '../lib/outbox.ts';
import { useBody } from '../lib/social.ts';
import { goalOf, isTest, keyOf, lastResult, valueText } from '../lib/test.ts';
import { bestOf, useHasPlan, useLog, useOwnDays, useParts, useRows, useWaiting } from '../lib/training.ts';
import type { Exercise } from '../lib/types.ts';
import { toUnit, weight } from '../lib/units.ts';
import { ENERGY, FEEL, isFor, isLogged, letterOf, needsBest, needsBody, prescription, resultText, setTarget, target, timeAndEffort, titleOf, type Item, type Part, type PartLog, type Result, type SetLog } from '../lib/workout.ts';
import { Corner } from '../ui/Corner.tsx';
import { FormatLine } from '../ui/FormatLine.tsx';
import { Icon } from '../ui/Icon.tsx';
import { InstallCard } from '../ui/InstallCard.tsx';
import { Mark } from '../ui/Mark.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { BestSheet, BodySheet } from './Best.tsx';
import { ExerciseSheet } from './ExercisePanel.tsx';
import { FeedbackSheet } from './FeedbackSheet.tsx';
import { Session } from './Session.tsx';
import { useMember } from './Shell.tsx';

const NOTHING: Result = { seconds: null, rounds: null, reps: null };

export function Today() {
  const me = useMember();
  const navigate = useNavigate();
  const { day = today() } = useSearch({ from: '/app/today' });
  const days = weekOf(day);
  const range = { user: me.userId, from: days[0]!, to: days[6]! };
  const week = useParts(me.workspaceId, range.from, range.to);
  const partLogs = useRows('part_logs', me.userId, me.workspaceId, range);
  const sets = useRows('set_logs', me.userId, me.workspaceId, { user: me.userId });
  const feedback = useRows('feedback', me.userId, me.workspaceId, range);
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: me.userId });
  const teams = useTeams(me.workspaceId);
  const own = useOwnDays(me.workspaceId, range.from, range.to);
  const planned = useHasPlan(me.workspaceId, me.role === 'client');
  const { unit } = me.settings;
  const library = useLibrary(me.workspaceId);
  const log = useLog(me.userId);
  const waiting = useWaiting(me.userId);
  const best = useMemo(() => bestOf(bests.data, me.userId), [bests.data, me.userId]);
  const byId = useMemo(() => new Map((library.data ?? []).map((e) => [e.id, e])), [library.data]);
  /** Which card is open: null follows the first one that isn't done yet. */
  const [picked, setPicked] = useState<string | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [watch, setWatch] = useState<Exercise | null>(null);
  const [lift, setLift] = useState<Item | null>(null);
  const [weighing, setWeighing] = useState(false);
  const body = useBody(me.workspaceId, me.userId).data;
  const cards = useRef(new Map<string, HTMLElement>());
  const place = (id: string) => () => cards.current.get(id)?.getBoundingClientRect();

  // A coach also sees plans of other people. This page is only their own.
  const mine = (week.data ?? []).filter((p) => isFor(p, me.userId, teams.data, own.data));
  const parts = mine.filter((p) => p.day === day);
  const logOf = (p: Part) => partLogs.data?.find((l) => l.part_id === p.id);
  const openId = picked ?? parts.find((p) => !logOf(p))?.id;
  const minutes = (all: Part[]) => all.reduce((n, p) => n + (p.minutes ?? 0), 0);
  const toDo = parts.filter((p) => !logOf(p));
  const sum = !parts.length ? 'Rest' : !toDo.length ? 'All done' : minutes(toDo) ? `${minutes(toDo)} min${toDo.length < parts.length ? ' left' : ''}` : '';
  const nextDay = days.find((d) => d > day && mine.some((p) => p.day === d));
  const nextMain = mine.find((p) => p.day === nextDay && p.kind !== 'warm_up');
  const tomorrow = mine.filter((p) => p.day === addDays(day, 1)).map(titleOf);
  const pick = (d: string) => { setPicked(null); void navigate({ to: '/today', search: d === today() ? {} : { day: d }, replace: true }); };
  const said = feedback.data?.find((f) => f.day === day);
  const running = parts.find((p) => p.id === session);

  const finish = (p: Part, result: Result = NOTHING) => {
    log({ table: 'part_logs', kind: 'save', row: { workspace_id: p.workspace_id, part_id: p.id, user_id: me.userId, day: p.day, ...result, done_at: new Date().toISOString() } });
    setPicked(null);
  };
  const undo = (p: Part, l: PartLog) => {
    log({ table: 'part_logs', kind: 'remove', row: { ...l } });
    setPicked(p.id);
  };
  const lastTime = (i: Item): SetLog | undefined =>
    (sets.data ?? []).filter((s) => s.exercise_id === i.exercise_id && s.day < day && s.kg && !s.test).sort((a, b) => b.day.localeCompare(a.day) || b.kg! - a.kg!)[0];

  const testValue = (s: SetLog) => (s.test && s.value ? valueText(goalOf(s.test), s.value, unit) : '');

  /** What a finished part says when it is closed: the time, the rounds, or the sets and the heaviest one. */
  const result = (p: Part, l: PartLog): string => {
    const whole = resultText(l);
    if (whole) return whole;
    const lifted = (sets.data ?? []).filter((s) => s.part_id === p.id);
    if (isTest(p)) return lifted.length === 1 ? testValue(lifted[0]!) : lifted.length ? `${lifted.length} results` : '';
    const top = Math.max(0, ...lifted.map((s) => s.kg ?? 0));
    return lifted.length ? `${lifted.length} ${lifted.length === 1 ? 'set' : 'sets'}${top ? `, ${weight(top, unit)}` : ''}` : '';
  };

  const failed = [week, partLogs, sets, feedback, bests, teams, own, planned].filter((q) => q.isError && !q.data);
  const loading = week.isPending || partLogs.isPending || sets.isPending || teams.isPending || own.isPending || (me.role === 'client' && planned.isPending);
  if (planned.data === false) return <Waiting />;
  return (
    <div className="narrow">
      <div className="head">
        <h1>{weekday(day)}</h1>
        <span className="tools"><span className="muted detail sum">{!loading && sum}</span><Corner /></span>
      </div>
      <WeekStrip day={day} kinds={(d) => mine.filter((p) => p.day === d).map((p) => p.kind)} onPick={pick} />
      <div className="between under">
        <p className="muted detail">{weekName(day)}</p>
        <WeekArrows day={day} onPick={pick} />
      </div>
      {waiting > 0 && (
        <div className="offline" role="status">
          <p className="detail">No connection. What you log is kept on this phone.</p>
          <button type="button" className="btn" onClick={() => void outboxFor(me.userId).flush()}>Try again</button>
        </div>
      )}
      {failed.length ? <Failed retry={() => failed.forEach((q) => void q.refetch())} /> : loading ? <Loading /> : !parts.length ? (
        <section className="card easy note rest-day" key={day}>
          <h2>Rest day</h2>
          <p>Nothing planned. {nextDay ? `${weekday(nextDay)} has ${nextMain ? titleOf(nextMain) : 'a workout'}, so sleep well.` : 'A walk counts, sleep counts more.'}</p>
        </section>
      ) : (
        <div className="pile" key={day}>
          {parts.map((p, n) => {
            const letter = letterOf(n);
            const done = logOf(p);
            const open = p.id === openId;
            const testing = isTest(p);
            const logged = testing ? p.items : p.items.filter((i) => isLogged(i, byId.get(i.exercise_id)));
            const started = (sets.data ?? []).some((s) => s.part_id === p.id);
            const needsSession = logged.length > 0 || p.score !== 'done';
            return (
              <section key={p.id} className={`card ${p.kind}`} ref={(el) => { if (el) cards.current.set(p.id, el); else cards.current.delete(p.id); }}>
                <button type="button" className="card-top" aria-expanded={open} onClick={() => setPicked(open ? 'none' : p.id)}>
                  <span className="what"><b><Mark>{letter}</Mark>{titleOf(p)}</b>{!open && p.items.length > 0 && <span className="muted detail">{p.items.map((i) => i.name).join(', ')}</span>}</span>
                  <span className="muted detail">
                    {done ? result(p, done) : timeAndEffort(p)}
                    {done && <span className="done"><Icon name="check" size={16} /><span className="hide">Done</span></span>}
                  </span>
                </button>
                <div className="fold" data-open={open} inert={!open}>
                  <div>
                    <div className="card-body">
                      <FormatLine part={p} />
                      {p.items.map((i, at) => {
                        const exercise = byId.get(i.exercise_id);
                        const mark = <Mark>{markOf(p, letter, at)}</Mark>;
                        const kg = i.plan ? Math.max(0, ...i.plan.map((s) => setTarget(s, best.get(i.exercise_id), unit, body) ?? 0)) || null : target(i, best.get(i.exercise_id), unit);
                        const own = testing ? (sets.data ?? []).find((s) => s.part_id === p.id && s.item_id === i.id) : undefined;
                        const before = i.test ? lastResult(sets.data ?? [], i.exercise_id, keyOf({ ...i, test: i.test }), day) : null;
                        const last = i.kg === null && (!i.plan || i.plan.some((s) => s.by === 'rpe' || s.by === 'rir' || !s.by)) && isLogged(i, exercise) ? lastTime(i) : undefined;
                        return (
                          <div key={i.id} className="todo">
                            <div>
                              {exercise ? <button type="button" className="see" onClick={() => setWatch(exercise)}>{mark}{i.name}{exercise.hasVideo && <Icon name="play" size={18} />}</button> : <b>{mark}{i.name}</b>}
                              <span className="muted detail">{[i.plan ? prescription(i, best.get(i.exercise_id), unit, body) : kg !== null && !i.test ? prescription({ ...i, pct: null, kg: null }) : prescription(i, undefined, unit), i.pct !== null && kg !== null ? `${i.pct}% of your best` : '', last ? `last time ${weight(last.kg!, unit)}` : '', before !== null ? `last time ${valueText(i.test!, before, unit)}` : ''].filter(Boolean).join(', ')}</span>
                              {needsBody(i) && body === null && <button type="button" className="see small" onClick={() => setWeighing(true)}>Add your body weight to see the weight</button>}
                              {needsBest(i) && !best.has(i.exercise_id) && <button type="button" className="see small" onClick={() => setLift(i)}>Set your best to see the weight</button>}
                            </div>
                            {own ? <p className="kg">{testValue(own)}</p> : kg !== null && <p className="kg">{toUnit(kg, unit)}<small>{unit}</small></p>}
                          </div>
                        );
                      })}
                      {p.note && <p className="steps">{p.note}</p>}
                      <div className="inline">
                        {needsSession
                          ? <button type="button" className={`btn ${done ? 'quiet' : ''}`} onClick={() => setSession(p.id)}>{done ? 'Change what you logged' : started ? 'Continue' : testing ? 'Save your results' : logged.length ? 'Log sets' : p.score === 'rounds' ? 'Save your rounds' : 'Save your time'}</button>
                          : done ? <button type="button" className="btn quiet" onClick={() => undo(p, done)}>Not done yet</button> : <button type="button" className="btn" onClick={() => finish(p)}>Mark as done</button>}
                        {done?.seconds && p.user_id === null && <Link to="/group" search={{ part: p.id }} className="btn">See the group</Link>}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
          <button type="button" className="card ink" onClick={() => setAsking(true)}>
            <b>{said && me.role === 'client' ? `${me.coach} has your note` : 'How did it go?'}</b>
            <span className="detail">{said ? `${FEEL[said.feel - 1]}, energy ${ENERGY[said.energy - 1]!.toLowerCase()}` : me.role === 'coach' ? 'For you' : `For ${me.coach}`}</span>
          </button>
          {!toDo.length && tomorrow.length > 0 && <p className="muted detail tomorrow">Tomorrow: {tomorrow.join(', ')}</p>}
        </div>
      )}
      <InstallCard />
      {running && (
        <Session letter={letterOf(parts.indexOf(running))} part={running} unit={unit} from={place(running.id)} byId={byId} best={best} body={body} onWeigh={() => setWeighing(true)} sets={sets.data ?? []} result={logOf(running) ?? null} userId={me.userId}
          onFinish={(r) => finish(running, r)} onClose={() => setSession(null)} />
      )}
      {asking && <FeedbackSheet day={day} coach={me.role === 'client' ? me.coach : null} ws={me.workspaceId} userId={me.userId} sent={said} onClose={() => setAsking(false)} />}
      {watch && <ExerciseSheet exercise={byId.get(watch.id) ?? watch} ws={me.workspaceId} onClose={() => setWatch(null)} />}
      {weighing && <BodySheet start={body ?? null} onClose={() => setWeighing(false)} />}
      {lift && <BestSheet ws={me.workspaceId} userId={me.userId} me={me.userId} exercise={{ id: lift.exercise_id, name: lift.name }} start={best.get(lift.exercise_id)} onClose={() => setLift(null)} />}
    </div>
  );
}

/** After joining, until the coach has written something. */
function Waiting() {
  const me = useMember();
  return (
    <div className="narrow">
      <div className="head"><span /><Corner /></div>
      <div className="blank" aria-hidden="true"><i className="warm_up" /><i className="strength" /><i className="engine" /><i className="easy" /></div>
      <h1>{me.coach} is writing your first week</h1>
      <p className="muted lead">Your workouts show up here as soon as they're ready.</p>
      <Link to="/messages" className="btn wide tall">Say hello to {me.coach}</Link>
      <InstallCard />
    </div>
  );
}
