import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { useLibrary, useTeams } from '../lib/data.ts';
import { addDays, monday, today, weekday, weekName, weekOf } from '../lib/days.ts';
import { calm, usePhone } from '../lib/device.ts';
import { DID_WORDS } from '../lib/done.ts';
import { markOf } from '../lib/format.ts';
import { useStarts } from '../lib/programHooks.ts';
import { stateOf } from '../lib/programs.ts';
import { useTold } from '../lib/history.ts';
import { outboxFor } from '../lib/outbox.ts';
import { usePhases } from '../lib/phaseHooks.ts';
import { phaseOn } from '../lib/phases.ts';
import { showsUp, useNextPlan } from '../lib/publish.ts';
import { askFor, missingRecord } from '../lib/records.ts';
import { resultOf, asDone } from '../lib/result.ts';
import { asksOf, canRank, loggedText, yourScore } from '../lib/scores.ts';
import { useBody } from '../lib/social.ts';
import { goalOf, isTest, keyOf, lastResult, valueText } from '../lib/test.ts';
import { bestOf, useHasPlan, useHeld, useLastVersions, useLog, useOwnDays, useParts, useRows } from '../lib/training.ts';
import type { Exercise } from '../lib/types.ts';
import { toUnit, weight } from '../lib/units.ts';
import { hasVersions, inVersion, logged as versionIn, startedIn, versionFor, versionName, versionsOf } from '../lib/versions.ts';
import { whenWords } from '../lib/when.ts';
import { ENERGY, FEEL, isFor, isLogged, letterOf, needsBest, needsBody, prescription, setTarget, target, timeAndEffort, titleOf, type Item, type Part, type PartLog, type Result, type SetLog } from '../lib/workout.ts';
import { Corner } from '../ui/Corner.tsx';
import { FormatLine } from '../ui/FormatLine.tsx';
import { Icon } from '../ui/Icon.tsx';
import { InstallCard } from '../ui/InstallCard.tsx';
import { Mark } from '../ui/Mark.tsx';
import { extrasOf, Marks } from '../ui/Marks.tsx';
import { Note } from '../ui/Note.tsx';
import { Segment } from '../ui/Segment.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { Waiting } from '../ui/Waiting.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { AskRecord, BestSheet, BodySheet } from './Best.tsx';
import { ClientWeek } from './ClientWeek.tsx';
import { CommentsSheet, LastComment } from './Comments.tsx';
import { ExerciseSheet } from './ExercisePanel.tsx';
import { FeedbackSheet } from './FeedbackSheet.tsx';
import { OtherPrograms, PlanReady, ProgramCard, programLine } from './ProgramCard.tsx';
import { OwnPhase } from './plan/PhaseLine.tsx';
import { Session } from './Session.tsx';
import { useMember } from './Shell.tsx';
import './today.css';

const VIEWS = [{ value: 'day', name: 'Day' }, { value: 'week', name: 'Week' }] satisfies { value: 'day' | 'week'; name: string }[];
const NOTHING: Result = { seconds: null, rounds: null, reps: null };

/** The card that was tapped keeps its title where it is while the open one folds above it. Then all of it stands above the bar with the tabs, or starts at its top when it is taller than that. */
function show(card: HTMLElement | undefined) {
  if (!card) return;
  const at = card.getBoundingClientRect().top;
  let free = true; // Until they scroll by themselves.
  const leave = () => { free = false; };
  addEventListener('wheel', leave, { once: true, passive: true });
  addEventListener('touchmove', leave, { once: true, passive: true });
  const hold = () => {
    if (!free) return;
    scrollBy({ top: card.getBoundingClientRect().top - at, behavior: 'instant' });
    if (card.parentElement?.getAnimations({ subtree: true }).some((a) => a instanceof CSSTransition)) return void requestAnimationFrame(hold);
    removeEventListener('wheel', leave);
    removeEventListener('touchmove', leave);
    const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(card);
    const tall = card.offsetHeight > innerHeight - parseFloat(scrollMarginTop) - parseFloat(scrollMarginBottom);
    card.scrollIntoView({ block: tall ? 'start' : 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  };
  requestAnimationFrame(hold);
}

export function Today() {
  const me = useMember();
  const navigate = useNavigate();
  const { day: opened, view, part: asked, first } = useSearch({ from: '/app/today' });
  /** A comment in the talk opens its session here. */
  const [session, setSession] = useState<string | null>(asked ?? null);
  /** The day it is, held while a session is open, or a workout around midnight would close by itself. */
  const [date, setDate] = useState(today);
  if (!session && date !== today()) setDate(today());
  const day = opened ?? date;
  const phone = usePhone();
  /** Seven columns need room, so phones keep the day. */
  const weekly = !phone && view === 'week';
  const now = today();
  const days = weekOf(day);
  const range = { user: me.userId, from: days[0]!, to: days[6]! };
  const week = useParts(me.workspaceId, range.from, range.to);
  const partLogs = useRows('part_logs', me.userId, me.workspaceId, range);
  // Each set that is sent reads its week again. The earlier ones can be years, so they are a list of their own.
  const recent = useRows('set_logs', me.userId, me.workspaceId, { user: me.userId, from: monday(date) });
  const earlier = useRows('set_logs', me.userId, me.workspaceId, { user: me.userId, to: addDays(monday(date), -1) });
  const sets = useMemo(() => recent.data && earlier.data && [...earlier.data, ...recent.data], [recent.data, earlier.data]);
  const feedback = useRows('feedback', me.userId, me.workspaceId, range);
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: me.userId });
  const teams = useTeams(me.workspaceId);
  const own = useOwnDays(me.workspaceId, range.from, range.to);
  const { data: phases, isPending: phasesPending } = usePhases(me);
  const phaseOf = (d: string) => phaseOn(phases ?? [], { user_id: me.userId, team_id: null }, d, teams.data);
  const planned = useHasPlan(me.workspaceId, me.userId, me.role === 'client');
  const programs = useStarts(me.workspaceId, me.userId);
  const starts = programs.data ?? [];
  /** A program without a section can't start, so it stays with the coach. */
  const given = starts.filter((s) => stateOf(s) === 'given' && s.sections > 0);
  const { unit } = me.settings;
  const library = useLibrary(me.workspaceId);
  const log = useLog(me.userId);
  const held = useHeld(me.userId);
  const best = useMemo(() => bestOf(bests.data, me.userId), [bests.data, me.userId]);
  const byId = useMemo(() => new Map((library.data ?? []).map((e) => [e.id, e])), [library.data]);
  /** Which card is open: null follows the first one that isn't done yet. */
  const [picked, setPicked] = useState<string | null>(asked ?? null);
  const [saying, setSaying] = useState<Part | null>(null);
  const [asking, setAsking] = useState(false);
  const [watch, setWatch] = useState<Exercise | null>(null);
  const [lift, setLift] = useState<Item | null>(null);
  /** Counts from a record they don't have yet. */
  const [askingFor, setAskingFor] = useState<Item | null>(null);
  const [weighing, setWeighing] = useState(false);
  const body = useBody(me.workspaceId, me.userId).data;
  const cards = useRef(new Map<string, HTMLElement>());
  const place = (id: string) => () => cards.current.get(id)?.getBoundingClientRect();

  // A coach also sees plans of other people. This page is only their own.
  const written = (week.data ?? []).filter((p) => isFor(p, me.userId, teams.data, own.data));
  const { tell, records } = useTold(me.userId, me.workspaceId, me.userId, written, unit);
  const mine = written.map(tell);
  /** Nothing is asked before the answers are here. */
  const missing = (i: Item) => records && missingRecord(i, records);
  const parts = mine.filter((p) => p.day === day);
  const logOf = (p: Part) => partLogs.data?.find((l) => l.part_id === p.id);
  const lastOf = useLastVersions(me.userId, me.workspaceId, range.from, mine, partLogs.data);
  /** Chosen in a session, before anything was logged. */
  const [versions, setVersions] = useState<Record<string, string>>({});
  const versionOf = (p: Part) => (!logOf(p) && !startedIn(p, sets ?? []) && versions[p.id]) || versionFor(p, { log: logOf(p), sets, last: lastOf(p) });
  /** The section with the exercises of their version. */
  const theirs = (p: Part) => (logOf(p) ? asDone(p, me.userId, { logs: partLogs.data!, sets: sets ?? [] }, byId) : inVersion(p, versionOf(p)));
  const nameOf = (p: Part) => (hasVersions(p) || logOf(p) ? versionName(p, logOf(p) ?? { version: versionOf(p) }) : '');
  const openId = picked ?? parts.find((p) => !logOf(p))?.id;
  const minutes = (all: Part[]) => all.reduce((n, p) => n + (p.minutes ?? 0), 0);
  const toDo = parts.filter((p) => !logOf(p));
  const nextDay = days.find((d) => d > day && mine.some((p) => p.day === d));
  const isDone = (d: string) => mine.some((p) => p.day === d) && mine.every((p) => p.day !== d || logOf(p));
  const nextMain = mine.find((p) => p.day === nextDay && p.kind !== 'warm_up');
  const tomorrow = mine.filter((p) => p.day === addDays(day, 1)).map(titleOf);
  const go = (d: string, as: 'day' | 'week' = weekly ? 'week' : 'day') => { setPicked(null); void navigate({ to: '/today', search: { ...(d === now ? {} : { day: d }), ...(as === 'week' ? { view: as } : {}) }, replace: true }); };
  const pick = (d: string) => go(d);
  const said = feedback.data?.find((f) => f.day === day);
  const running = mine.find((p) => p.id === session);

  /** Something to say how it went about, also when they train a day early. */
  const begun = Boolean(said) || toDo.length < parts.length;
  const finish = (p: Part) => {
    log({ table: 'part_logs', kind: 'save', row: { workspace_id: p.workspace_id, part_id: p.id, user_id: me.userId, day: p.day, ...NOTHING, ...versionIn(p, versionOf(p)), done_at: new Date().toISOString() } });
    setPicked(null);
  };
  const undo = (p: Part, l: PartLog) => {
    log({ table: 'part_logs', kind: 'remove', row: { ...l } });
    setPicked(p.id);
  };
  const lastTime = (i: Item): SetLog | undefined =>
    (sets ?? []).filter((s) => s.exercise_id === i.exercise_id && s.day < day && s.kg && !s.test).sort((a, b) => b.day.localeCompare(a.day) || b.kg! - a.kg!)[0];

  const testValue = (s: SetLog) => (s.test && s.value ? valueText(goalOf(s.test), s.value, unit) : '');
  const says = (p: Part) => resultOf(p, me.userId, { logs: partLogs.data ?? [], sets: sets ?? [] }, byId, unit);

  const failed = [week, partLogs, recent, earlier, feedback, bests, teams, own, planned].filter((q) => q.isError && !q.data);
  const loading = week.isPending || partLogs.isPending || !sets || library.isPending || teams.isPending || own.isPending || (me.role === 'client' && planned.isPending);

  // An empty day can still be hidden. Coaches see every plan, so nothing is hidden from them.
  const empty = (d: string) => !mine.some((p) => p.day === d);
  const next = useNextPlan(me.workspaceId, days[0]!, days[6]!, me.role === 'client' && !loading && days.some((d) => d >= now && empty(d)));
  const from = weekly || day < now ? now : day;
  const after = useNextPlan(me.workspaceId, addDays(days[0]!, 7), addDays(days[6]!, 7), me.role === 'client' && !loading && days.includes(now) && !mine.some((p) => p.day > from) && !next.isLoading && !next.data);
  const later = next.data ? showsUp(day, next.data) : after.data ? showsUp(addDays(day, 7), after.data) : '';
  const checking = next.isLoading || after.isLoading;
  const ahead = (weekly ? days[6]! : day) >= now;
  /** Nothing to show here before the plan shows up. */
  const isLater = ahead && later !== '' && (!mine.length || (!weekly && !parts.length && Boolean(next.data)));
  const sum = !parts.length ? (isLater || given.length ? '' : 'Rest') : !toDo.length ? 'All done' : minutes(toDo) ? `${minutes(toDo)} min` : '';

  const left = toDo.length > 0 && toDo.length < parts.length && minutes(toDo) > 0;

  // Someone new, so what waits for them comes before a day. It is read first, so the page doesn't change under them.
  if (me.role === 'client' && (first || planned.data === false)) {
    if (!programs.data) return programs.isError ? <Failed retry={() => void programs.refetch()} /> : <Waiting of={[programs]} />;
    if (given[0]) return <PlanReady key={given[0].id} start={given[0]} onStarted={(d) => go(d)} />;
    if (planned.data === false) return <BeforePlan />;
  }
  const phase = !loading && <OwnPhase day={day} days={weekly && days} phaseOf={phaseOf} goal={{ ws: me.workspaceId, person: me.userId }} />;
  return (
    <div className="today" data-week={weekly}>
      <div className="head">
        <h1>{weekly ? weekName(day) : weekday(day)}</h1>
        <span className="tools">
          {weekly ? <WeekArrows day={day} onPick={pick} /> : <span className="muted detail sum">{!loading && sum}{!loading && left && <span className="left"> left</span>}</span>}
          {!phone && <Segment label="Show" options={VIEWS} value={weekly ? 'week' : 'day'} onChange={(v) => go(day, v)} />}
          <Corner />
        </span>
      </div>
      {!weekly && (
        <>
          <div className="week-bar">
            <WeekStrip day={day} kinds={(d) => mine.filter((p) => p.day === d).map((p) => p.kind)} isDone={isDone} onPick={pick} />
            {!phone && <><p className="muted detail">{weekName(day)}</p><WeekArrows day={day} onPick={pick} /></>}
          </div>
          {/* Seven days leave no room beside them on a phone, so the arrows share the one line under them. */}
          {phone && (
            <div className="week-line">
              <div>
                {(!days.includes(now) || (!phasesPending && !phaseOf(day))) && <p className="muted detail">{weekName(day)}</p>}
                {phase}
              </div>
              <WeekArrows day={day} onPick={pick} />
            </div>
          )}
        </>
      )}
      {(weekly || !phone) && phase}
      {held && (
        <div className="offline" role="status">
          <p className="detail">No connection. What you log is kept on this {phone ? 'phone' : 'computer'}.</p>
          <button type="button" className="btn" onClick={() => void outboxFor(me.userId).flush()}>Try again</button>
        </div>
      )}
      {given.map((s) => <ProgramCard key={s.id} start={s} onStarted={(first) => go(first)} />)}
      {failed.length ? <Failed retry={() => failed.forEach((q) => void q.refetch())} /> : loading || (checking && (weekly || !parts.length)) ? <Waiting of={[week, partLogs, recent, earlier, library, teams, own, planned, next, after]} /> : isLater ? <Later title={later} onBack={() => pick(monday(addDays(now, -7)))} /> : weekly ? (
        <>
          {later && <p className="muted detail week-note">{later}</p>}
          <ClientWeek days={days} parts={mine.map(theirs)} versionOf={nameOf} programOf={(p) => programLine(starts, p)} phaseOf={phaseOf} best={best} body={body} unit={unit} hidden={Boolean(next.data)} resultOf={says} isDone={(p) => Boolean(logOf(p))} onOpen={setSession} />
        </>
      ) : !parts.length ? given.length ? null : (
        <section className="card easy note rest-day" key={day}>
          <h2>Rest day</h2>
          <p>Nothing planned. {nextDay ? `${weekday(nextDay)} has ${nextMain ? titleOf(nextMain) : 'a workout'}, so sleep well.` : later && ahead ? `${later}.` : 'A walk counts, sleep counts more.'}</p>
          {nextDay && <button type="button" className="btn quiet" onClick={() => { pick(nextDay); document.getElementById(`strip-${nextDay}`)?.focus(); }}>See {weekday(nextDay)}</button>}
        </section>
      ) : (
        <div className="pile" key={day}>
          {parts.map((planned, n) => {
            const p = theirs(planned);
            const version = nameOf(planned);
            const letter = letterOf(n);
            const done = logOf(p);
            const open = p.id === openId;
            const testing = isTest(p);
            const logged = testing ? p.items : p.items.filter((i) => isLogged(i, byId.get(i.exercise_id)));
            const started = (sets ?? []).some((s) => s.part_id === p.id);
            const result = says(planned);
            const logs = logged.length > 0 || asksOf(p).length > 0;
            /** Tips and pictures are in the session too. */
            const more = extrasOf(p).length > 0;
            const program = programLine(starts, p);
            return (
              <section key={p.id} className={`card ${p.kind}`} ref={(el) => { if (el) cards.current.set(p.id, el); else cards.current.delete(p.id); }}>
                <button type="button" className="card-top" aria-expanded={open} onClick={() => { setPicked(open ? 'none' : p.id); if (!open) show(cards.current.get(p.id)); }}>
                  <span className="what"><b><Mark>{letter}</Mark>{titleOf(p)}</b>{!open && p.items.length > 0 && <span className="muted detail">{p.items.map((i) => i.name).join(', ')}</span>}{program && <span className="muted detail">{program}</span>}{result && result !== DID_WORDS.done && <span className="detail went-how">{result}</span>}</span>
                  <span className="muted detail result">
                    <Marks has={extrasOf(p)} />
                    {done ? result === DID_WORDS.done && result : timeAndEffort(p)}
                    {done && <span className="done"><Icon name="check" size={16} />{result !== DID_WORDS.done && <span className="hide">Done</span>}</span>}
                  </span>
                </button>
                <div className="fold" data-open={open} inert={!open}>
                  <div>
                    <div className="card-body">
                      {version && <p className="how"><b>{version}</b><span className="muted detail">{versionsOf(planned).find((v) => v.id === versionOf(planned))?.about}</span></p>}
                      <FormatLine part={p} />
                      {p.items.map((i, at) => {
                        const exercise = byId.get(i.exercise_id);
                        const mark = <Mark>{markOf(p, letter, at)}</Mark>;
                        const kg = i.plan ? Math.max(0, ...i.plan.map((s) => setTarget(s, best.get(i.exercise_id), unit, body) ?? 0)) || null : target(i, best.get(i.exercise_id), unit);
                        const own = testing ? (sets ?? []).find((s) => s.part_id === p.id && s.item_id === i.id) : undefined;
                        const before = i.test ? lastResult(sets ?? [], i.exercise_id, keyOf({ ...i, test: i.test }), day) : null;
                        const last = i.kg === null && (!i.plan || i.plan.some((s) => s.by === 'rpe' || s.by === 'rir' || !s.by)) && isLogged(i, exercise) ? lastTime(i) : undefined;
                        return (
                          <div key={i.id} className="todo">
                            <div>
                              {exercise ? <button type="button" className="see" onClick={() => setWatch(exercise)}>{mark}{i.name}{exercise.hasVideo && <Icon name="play" size={18} />}</button> : <b>{mark}{i.name}</b>}
                              <span className="muted detail">{[i.plan ? prescription(i, best.get(i.exercise_id), unit, body) : kg !== null && !i.test ? prescription({ ...i, pct: null, kg: null }) : prescription(i, undefined, unit), i.pct !== null && kg !== null ? `${i.pct}% of your best` : '', shareText(i), last ? `last time ${weight(last.kg!, unit)}` : '', before !== null ? `last time ${valueText(i.test!, before, unit)}` : ''].filter(Boolean).join(', ')}</span>
                              {needsBody(i) && body === null && <button type="button" className="see small" onClick={() => setWeighing(true)}>Add your body weight to see the weight</button>}
                              {needsBest(i) && !best.has(i.exercise_id) && <button type="button" className="see small" onClick={() => setLift(i)}>Set your best to see the weight</button>}
                              {missing(i) && <button type="button" className="see small" onClick={() => setAskingFor(i)}>{askFor(i.from!, unit)}</button>}
                            </div>
                            {own ? <p className="kg">{testValue(own)}</p> : kg !== null && <p className="kg">{toUnit(kg, unit)}<small>{unit}</small></p>}
                          </div>
                        );
                      })}
                      {p.note && <Note text={p.note} />}
                      <div className="inline">
                        {logs || more
                          ? <button type="button" className={`btn ${done ? 'quiet' : ''}`} onClick={() => setSession(p.id)}>{done ? (logs ? 'Change what you logged' : 'Look at it again') : started ? 'Continue' : more ? 'Start' : testing ? 'Save your results' : logged.length ? 'Log sets' : `Save your ${yourScore(p.score)}`}</button>
                          : done ? <button type="button" className="btn quiet" onClick={() => undo(p, done)}>Not done yet</button> : <button type="button" className="btn" onClick={() => finish(planned)}>Mark as done</button>}
                        {!logs && !more && !done && hasVersions(planned) && <button type="button" className="btn quiet" onClick={() => setSession(p.id)}>Another version</button>}
                        {done && p.user_id === null && canRank(p.score) && loggedText(done, unit) && <Link to="/group" search={{ part: p.id }} className="btn">See the group</Link>}
                      </div>
                    </div>
                  </div>
                </div>
                <LastComment part={p} asks={Boolean(done) && open} onOpen={() => setSaying(p)} />
              </section>
            );
          })}
          {(day <= now || begun) && <button type="button" className={`card asks ${begun ? 'ink' : 'plain-card'}`} onClick={() => setAsking(true)}>
            <b>{said && me.role === 'client' ? `${me.coach} has your note` : toDo.length ? 'How did it go?' : 'All done. How did it go?'}</b>
            <span className="detail">{said ? `${FEEL[said.feel - 1]}, energy ${ENERGY[said.energy - 1]!.toLowerCase()}` : me.role === 'coach' ? 'For you' : `For ${me.coach}`}</span>
          </button>}
          {!toDo.length && (tomorrow.length > 0 || (later && ahead)) && <p className="muted detail tomorrow">{tomorrow.length ? `Tomorrow: ${tomorrow.join(', ')}` : later}</p>}
        </div>
      )}
      {!loading && <OtherPrograms starts={starts} parts={weekly ? mine : parts} day={weekly ? now : day} />}
      <InstallCard />
      {running && (
        <Session letter={letterOf(mine.filter((p) => p.day === running.day).indexOf(running))} part={running} version={versionOf(running)} onVersion={(id) => setVersions((old) => ({ ...old, [running.id]: id }))} unit={unit} from={place(running.id)} byId={byId} best={best} body={body} onWeigh={() => setWeighing(true)} missing={(i) => Boolean(missing(i))} onAsk={setAskingFor} sets={sets ?? []} result={logOf(running) ?? null} userId={me.userId}
          onDone={() => setPicked(null)} onUndo={() => { const l = logOf(running); if (l) undo(running, l); }} onClose={() => { setSession(null); if (asked) void navigate({ to: '/today', search: { day, ...(view ? { view } : {}) }, replace: true }); }} />
      )}
      {saying && <CommentsSheet part={saying} onClose={() => setSaying(null)} />}
      {asking && <FeedbackSheet day={day} coach={me.role === 'client' ? me.coach : null} ws={me.workspaceId} userId={me.userId} sent={said} onClose={() => setAsking(false)} />}
      {watch && <ExerciseSheet exercise={byId.get(watch.id) ?? watch} ws={me.workspaceId} onClose={() => setWatch(null)} />}
      {askingFor && <AskRecord item={askingFor} exercise={byId.get(askingFor.from!.exercise_id)} onClose={() => setAskingFor(null)} />}
      {weighing && <BodySheet start={body ?? null} onClose={() => setWeighing(false)} />}
      {lift && <BestSheet ws={me.workspaceId} userId={me.userId} me={me.userId} exercise={{ id: lift.exercise_id, name: lift.name }} start={best.get(lift.exercise_id)} onClose={() => setLift(null)} />}
    </div>
  );
}

/** "85% of your best 2000 m row", when every set is the same part of it. */
function shareText({ plan }: Item): string {
  const all = new Set(plan?.map((s) => (s.told?.load.includes('%') ? '' : (s.told?.share ?? ''))));
  return all.size === 1 ? [...all][0]! : '';
}

/** Says when a hidden plan shows up, instead of a rest day that may not be one. */
function Later({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <section className="calm">
      <h2>{title}</h2>
      <p className="muted">Until then, look back at what you did.</p>
      <button type="button" className="chip" onClick={onBack}>See last week</button>
    </section>
  );
}

/** After joining, until the coach has written something. */
function BeforePlan() {
  const me = useMember();
  const next = useNextPlan(me.workspaceId, today(), addDays(today(), 28), true);
  if (next.isLoading) return <Loading />;
  return (
    <div className="narrow">
      <div className="head"><span /><Corner /></div>
      <div className="blank" aria-hidden="true"><i className="warm_up" /><i className="strength" /><i className="engine" /><i className="easy" /></div>
      <h1>{next.data ? `Your first workouts show up ${whenWords(next.data.at)}` : `${me.coach} is writing your first week`}</h1>
      <p className="muted lead">{next.data ? "They're here from then on." : "Your workouts show up here as soon as they're ready."}</p>
      <Link to="/messages" className="btn wide tall">Say hello to {me.coach}</Link>
      <InstallCard />
    </div>
  );
}
