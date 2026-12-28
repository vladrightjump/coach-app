import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState, type DragEvent } from 'react';
import { usePeople, useTeams } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { addDays, addMonths, dayNumber, monthName, monthOf, shortWeekday, today, weekday, weekName, weekOf } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { loadsOn, totalOf } from '../lib/load.ts';
import { loosen } from '../lib/spread.ts';
import { bestOf, placeFor, useOwnDays, usePartActions, useParts, useRows } from '../lib/training.ts';
import { useBody } from '../lib/social.ts';
import { formatLine, markOf } from '../lib/format.ts';
import { isFor, letterOf, ownDay, prescription, timeAndEffort, titleOf, type Part } from '../lib/workout.ts';
import { Mark } from '../ui/Mark.tsx';
import type { Template } from '../lib/templates.ts';
import { Icon } from '../ui/Icon.tsx';
import { LoadBars } from '../ui/LoadBars.tsx';
import { Segment } from '../ui/Segment.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { Month } from './Month.tsx';
import { SelectionBar, useTicks } from './Selection.tsx';
import { SendSheet } from './SendSheet.tsx';
import { useMember } from './Shell.tsx';
import { SaveTemplate, TemplatesSheet } from './TemplatesSheet.tsx';

export function Plan() {
  const me = useMember();
  const phone = usePhone();
  const toast = useToast();
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/plan' });
  const day = search.day ?? today();
  const month = search.view === 'month';
  const days = weekOf(day);
  /** Every day on the screen. */
  const shown = month ? monthOf(day).flat() : days;
  const people = usePeople(me.workspaceId);
  const members = people.data?.members ?? [];
  const person = members.find((m) => m.user_id === search.who) ?? null;
  const teams = useTeams(me.workspaceId);
  const team = teams.data?.find((t) => t.id === search.who) ?? null;
  const who = person?.user_id ?? null;
  const teamId = team?.id ?? null;
  const isTarget = (p: Part) => p.user_id === who && p.team_id === teamId;
  const week = useParts(me.workspaceId, shown[0]!, shown.at(-1)!);
  const before = useParts(me.workspaceId, addDays(days[0]!, -7), addDays(days[0]!, -1));
  const own = useOwnDays(me.workspaceId, shown[0]!, shown.at(-1)!);
  const ownBefore = useOwnDays(me.workspaceId, addDays(days[0]!, -7), addDays(days[0]!, -1));
  const { unit } = me.settings;
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: null });
  const best = useMemo(() => (who ? bestOf(bests.data, who) : new Map<string, number>()), [bests.data, who]);
  const body = useBody(me.workspaceId, who).data;
  const { change, saveDay } = usePartActions(me.workspaceId);
  const [over, setOver] = useState<string | null>(null);
  const ticks = useTicks();
  const [open, setOpen] = useState<'templates' | 'keep' | null>(null);
  const [adding, setAdding] = useState<Template | null>(null);

  const failed = (e: unknown) => toast({ text: explain(e) });
  const go = (next: { day?: string; who?: string; view?: 'month' }) => void navigate({ to: '/plan', search: { ...search, ...next }, replace: true });
  // What the chosen person or team sees: shared parts, and for a person also those of their teams.
  const mine = (p: Part, changed = own.data) => isTarget(p) || (who ? isFor(p, who, teams.data, changed) : p.user_id === null && p.team_id === null);
  const parts = (week.data ?? []).filter((p) => mine(p));
  const last = (before.data ?? []).filter((p) => isTarget(p) && !p.own_day);
  const loads = loadsOn(parts, days);
  const loadBefore = totalOf(loadsOn((before.data ?? []).filter((p) => mine(p, ownBefore.data)), days.map((d) => addDays(d, -7))));
  const target = { user_id: who, team_id: teamId };
  const own7 = parts.filter(isTarget);
  const chosen = parts.filter((p) => ticks.on?.has(p.id));
  const undo = (hide: string[]) => () => void saveDay.mutateAsync({ hide }).catch(failed);
  const on = (d: string) => parts.filter((p) => p.day === d);
  const nextPosition = (d: string) => Math.max(0, ...(week.data ?? []).filter((p) => p.day === d).map((p) => p.position)) + 1;

  function drop(e: DragEvent, d: string) {
    e.preventDefault();
    setOver(null);
    const part = parts.find((p) => p.id === e.dataTransfer.getData('text/plain'));
    if (part && part.day !== d) change.mutate({ id: part.id, patch: { day: d, position: nextPosition(d) } }, { onError: failed });
  }
  async function copyLastWeek() {
    try {
      const save = await placeFor(me.workspaceId, loosen(last, addDays(days[0]!, -7)), [target], days[0]!);
      await saveDay.mutateAsync(save);
      toast({ text: 'Last week is copied', undo: undo(save.parts!.map((p) => p.id)) });
    } catch (e) {
      failed(e);
    }
  }
  const card = (p: Part, n: number) => (
    <div key={p.id} className="tickable" data-on={ticks.on?.has(p.id) ?? false} data-ticking={ticks.on !== null} {...ticks.card(p.id, phone)}>
    <Link to="/day" search={{ day: p.day, who: search.who, part: p.id }} className={`card part ${p.kind}`} draggable={!phone && !ticks.on} onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; }}>
      <span className="part-top"><b><Mark>{letterOf(n)}</Mark>{titleOf(p)}</b>{timeAndEffort(p) && <span className="muted detail">{timeAndEffort(p)}</span>}</span>
      {formatLine(p) && <span className="detail"><b>{formatLine(p)}</b></span>}
      {p.items.map((i, at) => <span key={i.id} className="line"><span><Mark>{markOf(p, letterOf(n), at)}</Mark>{i.name}</span><span>{prescription(i, best.get(i.exercise_id), unit, body)}</span></span>)}
      {p.note && <span className="detail muted steps">{p.note}</span>}
      {!isTarget(p) && <span className="detail muted">{p.team_id ? `For ${teams.data?.find((t) => t.id === p.team_id)?.name ?? 'a team'}` : 'For everyone'}</span>}
    </Link>
    <button type="button" className="tick" role="checkbox" aria-checked={ticks.on?.has(p.id) ?? false} aria-label={`Tick ${titleOf(p)} on ${weekday(p.day)}`} onClick={() => { if (!ticks.on) ticks.flip([p.id]); }}><Icon name="check" size={16} /></button>
    </div>
  );
  const copyLast = last.length > 0 && !parts.some(isTarget) && (
    <button type="button" className="btn quiet" disabled={saveDay.isPending} onClick={() => void copyLastWeek()}>
      <Icon name="copy" size={20} />Copy last week here
    </button>
  );

  return (
    <>
      <div className="head">
        <h1>{month ? monthName(day) : phone ? weekday(day) : weekName(day)}</h1>
        {month ? (
          <span className="tools">
            {day.slice(0, 7) !== today().slice(0, 7) && <button type="button" className="chip" onClick={() => go({ day: today() })}>Today</button>}
            <button type="button" className="ic" aria-label="Month before" onClick={() => go({ day: addMonths(day, -1) })}><Icon name="left" /></button>
            <button type="button" className="ic" aria-label="Month after" onClick={() => go({ day: addMonths(day, 1) })}><Icon name="right" /></button>
          </span>
        ) : <WeekArrows day={day} onPick={(d) => go({ day: d })} />}
      </div>
      <div className="chips who" role="group" aria-label="Show the plan for">
        <button type="button" className="chip" aria-pressed={!who && !teamId} onClick={() => go({ who: undefined })}>Everyone</button>
        {teams.data?.map((t) => <button key={t.id} type="button" className="chip" aria-pressed={teamId === t.id} onClick={() => go({ who: t.id })}><Icon name="people" size={18} />{t.name}</button>)}
        {members.map((m) => (
          <button key={m.user_id} type="button" className="chip" aria-pressed={who === m.user_id} onClick={() => go({ who: m.user_id })}>{m.user_id === me.userId ? 'Me' : m.name}</button>
        ))}
      </div>
      <div className="plan-tools">
        <Segment label="Show" options={[{ value: 'week', name: 'Week' }, { value: 'month', name: 'Month' }]} value={month ? 'month' : 'week'} onChange={(v) => { ticks.stop(); go({ view: v === 'month' ? 'month' : undefined }); }} />
        {!month && <button type="button" className="btn quiet" onClick={() => setOpen('templates')}>Templates</button>}
        {!month && parts.length > 0 && !ticks.on && <button type="button" className="btn quiet" onClick={ticks.start}>Select</button>}
      </div>
      {!month && who && days.some((d) => own.data?.has(ownDay(who, d))) && <p className="muted detail" style={{ marginBottom: 16 }}>{days.filter((d) => own.data?.has(ownDay(who, d))).map(weekday).join(' and ')} {days.filter((d) => own.data?.has(ownDay(who, d))).length > 1 ? 'are' : 'is'} different from the shared plan.</p>}
      {week.isError || people.isError || teams.isError || own.isError ? <Failed retry={() => { void week.refetch(); void people.refetch(); void teams.refetch(); void own.refetch(); }} /> : month ? (week.isPending ? <Loading /> : <Month day={day} who={search.who} parts={parts} />) : phone ? (
        <>
          <WeekStrip day={day} kinds={(d) => on(d).map((p) => p.kind)} onPick={(d) => go({ day: d })} />
          <div className="between under">
            <p className="muted detail">{weekName(day)}</p>
            {on(day).length > 0 && <Link to="/day" search={{ day, who: search.who }} className="btn quiet">Edit the day</Link>}
          </div>
          <LoadBars days={days} loads={loads} before={loadBefore} />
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
          <LoadBars days={days} loads={loads} before={loadBefore} />
          <div className="grid7">
            {days.map((d) => (
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is a shortcut, the day is also in the settings of a section
              <section key={d} aria-label={weekday(d)} data-over={over === d} onDragOver={(e) => { e.preventDefault(); if (over !== d) setOver(d); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }} onDrop={(e) => drop(e, d)}>
                <h2 data-today={d === today()}><Link to="/day" search={{ day: d, who: search.who }} aria-label={`Open ${weekday(d)}`}><span>{shortWeekday(d)}</span><span>{dayNumber(d)}</span></Link></h2>
                {ticks.on && on(d).length > 0 && <button type="button" className="see small" onClick={() => ticks.flip(on(d).map((p) => p.id))}>{on(d).every((p) => ticks.on!.has(p.id)) ? 'Untick the day' : 'Tick the day'}</button>}
                {on(d).map(card)}
                <Link to="/day" search={{ day: d, who: search.who }} className="ic add" aria-label={`Write ${weekday(d)}`}><Icon name="plus" size={20} /></Link>
              </section>
            ))}
          </div>
        </>
      )}
      {ticks.on && !month && <SelectionBar chosen={chosen} to={target} members={members} teams={teams.data ?? []} nextPosition={nextPosition} onStop={ticks.stop} />}
      {open === 'templates' && (
        <TemplatesSheet kinds={['week', 'day', 'section']} onPick={(t) => { setAdding(t); setOpen(null); }} keep={own7.length ? { label: 'Save this week as a template', onKeep: () => setOpen('keep') } : undefined} onClose={() => setOpen(null)} />
      )}
      {open === 'keep' && <SaveTemplate kind="week" parts={loosen(own7, days[0]!)} name="" onClose={() => setOpen(null)} />}
      {adding && (
        <SendSheet title={`Add ${adding.name}`} sections={adding.parts} first={adding.kind === 'week' ? days[0]! : day} to={target} members={members} teams={teams.data ?? []}
          onSent={(text, back) => toast({ text, undo: undo(back.hide!) })} onClose={() => setAdding(null)} />
      )}
    </>
  );
}
