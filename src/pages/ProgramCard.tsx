import { useState } from 'react';
import { addDays, dayMonth, dayNumber, monday, shortWeekday, today, weekday, weekName } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { useStartActions } from '../lib/programHooks.ts';
import { aboutProgram, dayLine, dayOf, firstDays, type Start } from '../lib/programs.ts';
import type { Part } from '../lib/workout.ts';
import { Corner } from '../ui/Corner.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import './programs.css';
import { useMember } from './Shell.tsx';

/** What a program is, without a word about its days. */
export const aboutStart = (s: Start) => <>{aboutProgram(s)}.{s.level && <> For: {s.level.replace(/\.$/, '')}.</>}</>;

type Props = { start: Start; onStarted: (first: string) => void };
/** A program the person was given, on top of their day until they pick its first day. */
export function ProgramCard({ start, onStarted }: Props) {
  const me = useMember();
  return (
    <section className="card strength program-card" aria-label={start.name}>
      {me.role === 'client' && <p className="muted detail">From {me.coach}</p>}
      <h2>{start.name}</h2>
      <p>{aboutStart(start)}</p>
      <FirstDay start={start} onStarted={onStarted} at={firstDays()[1]!} />
    </section>
  );
}

/** Asks for the day that becomes Day 1. `at` is chosen before a tap. */
export function FirstDay({ start, onStarted, at }: Props & { at: string }) {
  const { workspaceId } = useMember();
  const toast = useToast();
  const { start: begin } = useStartActions(workspaceId);
  const days = firstDays();
  const [picked, setPicked] = useState(at);
  const [finding, setFinding] = useState(false);
  const other = !days.includes(picked);
  // This is gone from the page as soon as it started, so it doesn't wait for its own callbacks.
  const go = () => begin.mutateAsync({ id: start.id, first: picked }).then((first) => { // Another phone can have picked a day before this one.
    toast({ text: `Day 1 is on ${weekday(first)} ${dayMonth(first)}` });
    onStarted(first);
  }, () => undefined);
  return (
    <div className="first-day">
      <b id={`first-${start.id}`}>Pick your first day</b>
      <div role="group" aria-labelledby={`first-${start.id}`}>
        {days.map((d) => <button key={d} type="button" aria-pressed={d === picked} aria-label={`${weekday(d)} ${dayMonth(d)}`} onClick={() => setPicked(d)}><small>{d === today() ? 'Today' : shortWeekday(d)}</small><b>{dayNumber(d)}</b></button>)}
        <button type="button" aria-haspopup="dialog" aria-pressed={other} aria-label={other ? `${weekday(picked)} ${dayMonth(picked)}, or another day` : 'Another day'} onClick={() => setFinding(true)}><small>{other ? shortWeekday(picked) : 'Other'}</small><b>{other ? dayNumber(picked) : '...'}</b></button>
      </div>
      {begin.isError && <p className="alert-on-card detail" role="alert">{explain(begin.error)}</p>}
      <button type="button" className="btn wide tall" disabled={begin.isPending} onClick={() => void go()}>{begin.isPending ? 'Starting' : `Start on ${weekday(picked)}${other ? ` ${dayMonth(picked)}` : ''}`}</button>
      {finding && <Sheet label="Your first day" onClose={() => setFinding(false)}><SheetHead title="Your first day" /><Other start={picked} onPick={setPicked} /></Sheet>}
    </div>
  );
}
function Other({ start, onPick }: { start: string; onPick: (day: string) => void }) {
  const close = useClose();
  const [day, setDay] = useState(start);
  const past = day < today();
  return (
    <div className="stack">
      <div className="between"><b>{weekName(day)}</b><WeekArrows day={day} onPick={setDay} /></div>
      <WeekStrip day={day} kinds={() => []} onPick={setDay} />
      <p className="muted detail" aria-live="polite">{weekday(day)} {dayMonth(day)}{past ? ' is over. Pick today or later.' : ''}</p>
      <button type="button" className="btn wide tall" disabled={past} onClick={() => { onPick(day); close(); }}>Choose this day</button>
    </div>
  );
}

/** The first screen of someone who joined and has a plan waiting. A new plan starts on a Monday, unless they pick another day. */
export function PlanReady({ start, onStarted }: Props) {
  const me = useMember();
  return (
    <div className="plan-ready">
      <div className="head"><span /><Corner /></div>
      <section>
        <p className="muted">Welcome, {me.name}</p>
        <h1>Your plan is ready</h1>
        <p>{start.name}. {aboutProgram(start)}.</p>
        <FirstDay start={start} onStarted={onStarted} at={addDays(monday(today()), 7)} />
      </section>
    </div>
  );
}

/** "Day 3 of 28, Base for HYROX", on the sections of a program. A program that was stopped keeps its days on what they did in it. */
export function programLine(starts: Start[], { start_id, day }: Pick<Part, 'start_id' | 'day'>): string {
  const start = starts.find((s) => s.id === start_id);
  const n = start && dayOf({ ...start, stopped_on: null }, day);
  return n ? `Day ${n} of ${start.length}, ${start.name}` : '';
}
/** Under the workouts, a line for each program that runs or is still ahead and has no section in them. */
export function OtherPrograms({ starts, parts, day }: { starts: Start[]; parts: Part[]; day: string }) {
  const on = starts.filter((s) => (dayOf(s, day) !== null || (!s.stopped_on && s.first_day && s.first_day > day)) && !parts.some((p) => p.start_id === s.id));
  if (!on.length) return null;
  return <ul className="program-lines muted detail">{on.map((s) => <li key={s.id}>{dayLine(s, day)}, {s.name}</li>)}</ul>;
}
