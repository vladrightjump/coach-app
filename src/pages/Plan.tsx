import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { usePeople, useTeams } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { addDays, monthOf, today, weekday, weekOf } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { loadsOn, totalOf } from '../lib/load.ts';
import { loosen } from '../lib/spread.ts';
import { bestOf, placeFor, useOwnDays, usePartActions, useParts, useRows } from '../lib/training.ts';
import { useBody } from '../lib/social.ts';
import { isFor, ownDay, type Part } from '../lib/workout.ts';
import type { Template } from '../lib/templates.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Month } from './Month.tsx';
import type { CardView } from './plan/PartCard.tsx';
import { PlanHead, type Go } from './plan/PlanHead.tsx';
import { Week } from './plan/Week.tsx';
import { SelectionBar, useTicks } from './Selection.tsx';
import { SendSheet } from './SendSheet.tsx';
import { useMember } from './Shell.tsx';
import { SaveTemplate, TemplatesSheet } from './TemplatesSheet.tsx';

/** The plan of everyone, a team or one person. Holds what is chosen; its parts are in the plan folder. */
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
  const ticks = useTicks();
  const [open, setOpen] = useState<'templates' | 'keep' | null>(null);
  const [adding, setAdding] = useState<Template | null>(null);

  const failed = (e: unknown) => toast({ text: explain(e) });
  const go: Go = (next) => void navigate({ to: '/plan', search: { ...search, ...next }, replace: true });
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
  const nextPosition = (d: string) => Math.max(0, ...(week.data ?? []).filter((p) => p.day === d).map((p) => p.position)) + 1;
  const different = who ? days.filter((d) => own.data?.has(ownDay(who, d))) : [];
  const view: CardView = { phone, who: search.who, isTarget, teams: teams.data, best, body, unit, ticks };

  function drop(id: string, d: string) {
    const part = parts.find((p) => p.id === id);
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
  const copyLast = last.length > 0 && !parts.some(isTarget) && (
    <button type="button" className="btn quiet" disabled={saveDay.isPending} onClick={() => void copyLastWeek()}>
      <Icon name="copy" size={20} />Copy last week here
    </button>
  );

  return (
    <>
      <PlanHead day={day} month={month} chosen={who ?? teamId} members={members} teams={teams.data} go={go} onView={(v) => { ticks.stop(); go({ view: v === 'month' ? 'month' : undefined }); }}
        onTemplates={() => setOpen('templates')} onSelect={!month && parts.length > 0 && !ticks.on ? ticks.start : undefined} />
      {!month && different.length > 0 && <p className="muted detail" style={{ marginBottom: 16 }}>{different.map(weekday).join(' and ')} {different.length > 1 ? 'are' : 'is'} different from the shared plan.</p>}
      {week.isError || people.isError || teams.isError || own.isError ? <Failed retry={() => { void week.refetch(); void people.refetch(); void teams.refetch(); void own.refetch(); }} />
        : month ? (week.isPending ? <Loading /> : <Month day={day} who={search.who} parts={parts} />)
        : <Week day={day} days={days} parts={parts} loading={week.isPending} loads={loads} before={loadBefore} view={view} go={go} onDrop={drop} copyLast={copyLast}
            empty={person || team ? `Write what ${person?.user_id === me.userId ? 'you do' : `${(person ?? team)!.name} does`} on ${weekday(day)}.` : `Write what everyone does on ${weekday(day)}, or pick a team or one person above.`} />}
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
