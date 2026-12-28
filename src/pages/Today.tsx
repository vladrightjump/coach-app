import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useLibrary, useTeams } from '../lib/data.ts';
import { today, weekday, weekOf } from '../lib/days.ts';
import { bestOf, useLog, useParts, useRows, useWaiting } from '../lib/training.ts';
import type { Exercise } from '../lib/types.ts';
import { clock, isFor, isLogged, prescription, target, type Item, type Part, type PartLog, type SetLog } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { InstallCard } from '../ui/InstallCard.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { BestSheet } from './Best.tsx';
import { ExerciseSheet } from './ExercisePanel.tsx';
import { FeedbackSheet } from './FeedbackSheet.tsx';
import { Session } from './Session.tsx';
import { useMember } from './Shell.tsx';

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

  // A coach also sees plans of other people. This page is only their own.
  const mine = (week.data ?? []).filter((p) => isFor(p, me.userId, teams.data));
  const parts = mine.filter((p) => p.day === day);
  const logOf = (p: Part) => partLogs.data?.find((l) => l.part_id === p.id);
  const openId = picked ?? parts.find((p) => !logOf(p))?.id;
  const minutes = parts.reduce((n, p) => n + (p.minutes ?? 0), 0);
  const said = feedback.data?.find((f) => f.day === day);
  const running = parts.find((p) => p.id === session);

  const finish = (p: Part, seconds: number | null = null) => {
    log({ table: 'part_logs', kind: 'save', row: { workspace_id: p.workspace_id, part_id: p.id, user_id: me.userId, day: p.day, seconds, done_at: new Date().toISOString() } });
    setPicked(null);
  };
  const undo = (p: Part, l: PartLog) => {
    log({ table: 'part_logs', kind: 'remove', row: { ...l } });
    setPicked(p.id);
  };
  const lastTime = (i: Item): SetLog | undefined =>
    (sets.data ?? []).filter((s) => s.exercise_id === i.exercise_id && s.day < day && s.kg).sort((a, b) => b.day.localeCompare(a.day) || b.kg! - a.kg!)[0];

  const failed = [week, partLogs, sets, feedback, bests, teams].filter((q) => q.isError && !q.data);
  const loading = week.isPending || partLogs.isPending || sets.isPending || teams.isPending;
  return (
    <div className="narrow">
      <div className="head">
        <h1>{weekday(day)}</h1>
        <WeekArrows day={day} onPick={(d) => { setPicked(null); void navigate({ to: '/today', search: d === today() ? {} : { day: d }, replace: true }); }} />
      </div>
      <WeekStrip day={day} kinds={(d) => mine.filter((p) => p.day === d).map((p) => p.kind)} onPick={(d) => { setPicked(null); void navigate({ to: '/today', search: d === today() ? {} : { day: d }, replace: true }); }} />
      {waiting > 0 && <p className="offline detail" role="status">What you logged is kept on this phone. It will be sent when there's a connection.</p>}
      {failed.length ? <Failed retry={() => failed.forEach((q) => void q.refetch())} /> : loading ? <Loading /> : !parts.length ? (
        <div className="empty">
          <h2>Rest day</h2>
          <p className="muted">Nothing planned. A walk counts, sleep counts more.</p>
        </div>
      ) : (
        <div className="pile" key={day}>
          {minutes > 0 && <p className="muted detail pile-top">{minutes} min</p>}
          {parts.map((p) => {
            const done = logOf(p);
            const open = p.id === openId;
            const logged = p.items.filter((i) => isLogged(i, byId.get(i.exercise_id)));
            const started = (sets.data ?? []).some((s) => s.part_id === p.id);
            const needsSession = logged.length > 0 || p.score === 'time';
            return (
              <section key={p.id} className={`card ${p.kind}`}>
                <button type="button" className="card-top" aria-expanded={open} onClick={() => setPicked(open ? 'none' : p.id)}>
                  <b>{p.name}</b>
                  <span className="muted detail">
                    {done ? (done.seconds ? clock(done.seconds) : '') : p.minutes ? `${p.minutes} min` : ''}
                    {done && <span className="done"><Icon name="check" size={16} /><span className="hide">Done</span></span>}
                  </span>
                </button>
                <div className="fold" data-open={open} inert={!open}>
                  <div>
                    <div className="card-body">
                      {p.items.map((i) => {
                        const exercise = byId.get(i.exercise_id);
                        const kg = target(i, best.get(i.exercise_id));
                        const last = i.kg === null && isLogged(i, exercise) ? lastTime(i) : undefined;
                        return (
                          <div key={i.id} className="todo">
                            <div>
                              {exercise ? <button type="button" className="see" onClick={() => setWatch(exercise)}>{i.name}{exercise.hasVideo && <Icon name="play" size={18} />}</button> : <b>{i.name}</b>}
                              <span className="muted detail">{[kg !== null ? prescription({ ...i, pct: null, kg: null }) : prescription(i), i.pct !== null && kg !== null ? `${i.pct}% of your best` : '', last ? `last time ${last.kg} kg` : ''].filter(Boolean).join(', ')}</span>
                              {i.pct !== null && !best.has(i.exercise_id) && <button type="button" className="see small" onClick={() => setLift(i)}>Set your best to see the weight</button>}
                            </div>
                            {kg !== null && <p className="kg">{kg}<small>kg</small></p>}
                          </div>
                        );
                      })}
                      {p.note && <p className="steps">{p.note}</p>}
                      <div className="inline">
                        {needsSession
                          ? <button type="button" className={`btn ${done ? 'quiet' : ''}`} onClick={() => setSession(p.id)}>{done ? 'Change what you logged' : started ? 'Continue' : logged.length ? 'Log sets' : 'Log your time'}</button>
                          : done ? <button type="button" className="btn quiet" onClick={() => undo(p, done)}>Not done yet</button> : <button type="button" className="btn" onClick={() => finish(p)}>Mark as done</button>}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
          <button type="button" className="card ink" onClick={() => setAsking(true)}>
            <b>How did it go?</b>
            <span className="detail">{said ? 'Sent' : me.role === 'coach' ? 'For you' : 'For your coach'}{said && <span className="done"><Icon name="check" size={16} /></span>}</span>
          </button>
        </div>
      )}
      <InstallCard />
      {running && (
        <Session part={running} byId={byId} best={best} sets={sets.data ?? []} seconds={logOf(running)?.seconds ?? null} userId={me.userId}
          onFinish={(seconds) => finish(running, seconds)} onClose={() => setSession(null)} />
      )}
      {asking && <FeedbackSheet day={day} ws={me.workspaceId} userId={me.userId} sent={said} onClose={() => setAsking(false)} />}
      {watch && <ExerciseSheet exercise={byId.get(watch.id) ?? watch} ws={me.workspaceId} onClose={() => setWatch(null)} />}
      {lift && <BestSheet ws={me.workspaceId} userId={me.userId} me={me.userId} exercise={{ id: lift.exercise_id, name: lift.name }} start={best.get(lift.exercise_id)} onClose={() => setLift(null)} />}
    </div>
  );
}
