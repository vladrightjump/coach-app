import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState, type DragEvent } from 'react';
import { usePeople, useTeams } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { addDays, dayNumber, shortWeekday, today, weekday, weekName, weekOf } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { bestOf, useOwnDays, usePartActions, useParts, useRows } from '../lib/training.ts';
import { formatLine } from '../lib/format.ts';
import { isFor, letterOf, markOf, ownDay, prescription, titleOf, type Part } from '../lib/workout.ts';
import { Mark } from '../ui/Mark.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { useMember } from './Shell.tsx';

export function Plan() {
  const me = useMember();
  const phone = usePhone();
  const toast = useToast();
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/plan' });
  const day = search.day ?? today();
  const days = weekOf(day);
  const people = usePeople(me.workspaceId);
  const members = people.data?.members ?? [];
  const person = members.find((m) => m.user_id === search.who) ?? null;
  const teams = useTeams(me.workspaceId);
  const team = teams.data?.find((t) => t.id === search.who) ?? null;
  const who = person?.user_id ?? null;
  const teamId = team?.id ?? null;
  const isTarget = (p: Part) => p.user_id === who && p.team_id === teamId;
  const week = useParts(me.workspaceId, days[0]!, days[6]!);
  const before = useParts(me.workspaceId, addDays(days[0]!, -7), addDays(days[0]!, -1));
  const own = useOwnDays(me.workspaceId, days[0]!, days[6]!);
  const { unit } = me.settings;
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: null });
  const best = useMemo(() => (who ? bestOf(bests.data, who) : new Map<string, number>()), [bests.data, who]);
  const { change, copyWeek } = usePartActions(me.workspaceId);
  const [over, setOver] = useState<string | null>(null);

  const go = (next: { day?: string; who?: string }) => void navigate({ to: '/plan', search: { ...search, ...next }, replace: true });
  // What the chosen person or team sees: shared parts, and for a person also those of their teams.
  const mine = (p: Part) => isTarget(p) || (who ? isFor(p, who, teams.data, own.data) : p.user_id === null && p.team_id === null);
  const parts = (week.data ?? []).filter(mine);
  const last = (before.data ?? []).filter((p) => isTarget(p) && !p.own_day);
  const on = (d: string) => parts.filter((p) => p.day === d);
  const nextPosition = (d: string) => Math.max(0, ...(week.data ?? []).filter((p) => p.day === d).map((p) => p.position)) + 1;

  function drop(e: DragEvent, d: string) {
    e.preventDefault();
    setOver(null);
    const part = parts.find((p) => p.id === e.dataTransfer.getData('text/plain'));
    if (part && part.day !== d) change.mutate({ id: part.id, patch: { day: d, position: nextPosition(d) } }, { onError: (err) => toast({ text: explain(err) }) });
  }
  const card = (p: Part, n: number) => (
    <Link key={p.id} to="/day" search={{ day: p.day, who: search.who, part: p.id }} className={`card part ${p.kind}`} draggable={!phone} onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; }}>
      <span className="part-top"><b><Mark>{letterOf(n)}</Mark>{titleOf(p)}</b>{p.minutes && <span className="muted detail">{p.minutes} min</span>}</span>
      {formatLine(p) && <span className="detail"><b>{formatLine(p)}</b></span>}
      {p.items.map((i, at, all) => <span key={i.id} className="line"><span><Mark>{markOf(letterOf(n), at, all.length)}</Mark>{i.name}</span><span>{prescription(i, best.get(i.exercise_id), unit)}</span></span>)}
      {p.note && <span className="detail muted steps">{p.note}</span>}
      {!isTarget(p) && <span className="detail muted">{p.team_id ? `For ${teams.data?.find((t) => t.id === p.team_id)?.name ?? 'a team'}` : 'For everyone'}</span>}
    </Link>
  );
  const copyLast = last.length > 0 && !parts.some(isTarget) && (
    <button type="button" className="btn quiet" disabled={copyWeek.isPending}
      onClick={() => copyWeek.mutate({ parts: last, days: 7 }, { onError: (e) => toast({ text: explain(e) }) })}>
      <Icon name="copy" size={20} />Copy last week here
    </button>
  );

  return (
    <>
      <div className="head">
        <h1>{phone ? weekday(day) : weekName(day)}</h1>
        <WeekArrows day={day} onPick={(d) => go({ day: d })} />
      </div>
      <div className="chips who" role="group" aria-label="Show the plan for">
        <button type="button" className="chip" aria-pressed={!who && !teamId} onClick={() => go({ who: undefined })}>Everyone</button>
        {teams.data?.map((t) => <button key={t.id} type="button" className="chip" aria-pressed={teamId === t.id} onClick={() => go({ who: t.id })}><Icon name="people" size={18} />{t.name}</button>)}
        {members.map((m) => (
          <button key={m.user_id} type="button" className="chip" aria-pressed={who === m.user_id} onClick={() => go({ who: m.user_id })}>{m.user_id === me.userId ? 'Me' : m.name}</button>
        ))}
      </div>
      {who && days.some((d) => own.data?.has(ownDay(who, d))) && <p className="muted detail" style={{ marginBottom: 16 }}>{days.filter((d) => own.data?.has(ownDay(who, d))).map(weekday).join(' and ')} {days.filter((d) => own.data?.has(ownDay(who, d))).length > 1 ? 'are' : 'is'} different from the shared plan.</p>}
      {week.isError || people.isError || teams.isError || own.isError ? <Failed retry={() => { void week.refetch(); void people.refetch(); void teams.refetch(); void own.refetch(); }} /> : phone ? (
        <>
          <WeekStrip day={day} kinds={(d) => on(d).map((p) => p.kind)} onPick={(d) => go({ day: d })} />
          <div className="between under">
            <p className="muted detail">{weekName(day)}</p>
            {on(day).length > 0 && <Link to="/day" search={{ day, who: search.who }} className="btn quiet">Edit the day</Link>}
          </div>
          {week.isPending ? <Loading /> : (
            <div className="pile" key={day}>
              {on(day).map(card)}
              {!on(day).length && (
                <div className="empty">
                  <h2>Nothing yet</h2>
                  <p className="muted">{person || team ? `Write what ${person?.user_id === me.userId ? 'you do' : `${(person ?? team)!.name} does`} on ${weekday(day)}.` : `Write what everyone does on ${weekday(day)}, or pick a team or one person above.`}</p>
                  <Link to="/day" search={{ day, who: search.who }} className="btn">Write the day</Link>
                  {copyLast}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {copyLast && <div style={{ marginBottom: 16 }}>{copyLast}</div>}
          <div className="grid7">
            {days.map((d) => (
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is a shortcut, the day is also in the settings of a section
              <section key={d} aria-label={weekday(d)} data-over={over === d} onDragOver={(e) => { e.preventDefault(); if (over !== d) setOver(d); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }} onDrop={(e) => drop(e, d)}>
                <h2 data-today={d === today()}><Link to="/day" search={{ day: d, who: search.who }} aria-label={`Open ${weekday(d)}`}><span>{shortWeekday(d)}</span><span>{dayNumber(d)}</span></Link></h2>
                {on(d).map(card)}
                <Link to="/day" search={{ day: d, who: search.who }} className="ic add" aria-label={`Write ${weekday(d)}`}><Icon name="plus" size={20} /></Link>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
