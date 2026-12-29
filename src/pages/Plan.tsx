import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { usePeople, useTeams } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { addDays, daysBetween, monthOf, today, weekday, weekOf } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { kept } from '../lib/groups.ts';
import { countedIn, countOf as countDone, groupWent } from '../lib/done.ts';
import { useTold } from '../lib/history.ts';
import { needsRecords } from '../lib/records.ts';
import { useLayers } from '../lib/layers.ts';
import { loadsOn, totalOf } from '../lib/load.ts';
import { wentOf, asDone } from '../lib/result.ts';
import { useStarts } from '../lib/programHooks.ts';
import { dayOf } from '../lib/programs.ts';
import { usePhases } from '../lib/phaseHooks.ts';
import { aimOf, lengthOf, phaseOn } from '../lib/phases.ts';
import { inWords } from '../lib/shared.ts';
import { loosen } from '../lib/spread.ts';
import { useRules } from '../lib/publish.ts';
import { isHidden, ruleWords } from '../lib/when.ts';
import { bestOf, placeFor, useOwnDays, usePartActions, useParts, useRows, useWent, type DaySave } from '../lib/training.ts';
import { useBody } from '../lib/social.ts';
import { inPlanOf, isFor, many, ownDay, titleOf, type Part } from '../lib/workout.ts';
import type { Loose } from '../lib/spread.ts';
import type { Template } from '../lib/templates.ts';
import { WordsBar } from '../ui/ActionBar.tsx';
import { Icon } from '../ui/Icon.tsx';
import { LoadLine } from '../ui/LoadBars.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Month } from './Month.tsx';
import { Beside } from './plan/Beside.tsx';
import { fit, Print } from './plan/Print.tsx';
import { choicesOf, keyOf } from './plan/choices.ts';
import { setCopied, useCopied } from './plan/copied.ts';
import type { CardView } from './plan/PartCard.tsx';
import { GroupedPeople } from './plan/People.tsx';
import './plan/plan.css';
import { PhaseLine } from './plan/PhaseLine.tsx';
import { PlanHead, type Go } from './plan/PlanHead.tsx';
import { Week } from './plan/Week.tsx';
import { FirstSteps } from './FirstSteps.tsx';
import { NEW, ProgramForm } from './ProgramForm.tsx';
import { PhaseSheet } from './PhaseSheet.tsx';
import { PublishSheet, ruleNow } from './PublishSheet.tsx';
import { canMove, countOf, focusSoon, placesAfter, SelectionBar, useTicks } from './Selection.tsx';
import { Said, SendSheet } from './SendSheet.tsx';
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
  // The tab opens the same plan again, see the route.
  useEffect(() => { kept.who = search.who; }, [search.who]);
  const members = people.data?.members ?? [];
  const person = members.find((m) => m.user_id === search.who) ?? null;
  const teams = useTeams(me.workspaceId);
  const team = teams.data?.find((t) => t.id === search.who) ?? null;
  const who = person?.user_id ?? null;
  const teamId = team?.id ?? null;
  const isTarget = (p: Part) => inPlanOf(p, { user_id: who, team_id: teamId });
  const week = useParts(me.workspaceId, shown[0]!, shown.at(-1)!);
  const before = useParts(me.workspaceId, addDays(days[0]!, -7), addDays(days[0]!, -1));
  const own = useOwnDays(me.workspaceId, shown[0]!, shown.at(-1)!);
  const ownBefore = useOwnDays(me.workspaceId, addDays(days[0]!, -7), addDays(days[0]!, -1));
  const { unit } = me.settings;
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: null });
  const best = useMemo(() => (who ? bestOf(bests.data, who) : new Map<string, number>()), [bests.data, who]);
  const { data: body, isPending: noBody } = useBody(me.workspaceId, who);
  const { change, saveDay } = usePartActions(me.workspaceId);
  const rules = useRules(me.workspaceId);
  const starts = useStarts(me.workspaceId, who).data;
  const layers = useLayers();
  const results = !month && layers.shows('results');
  const went = useWent(me.userId, me.workspaceId, { user: who, from: shown[0]!, to: shown.at(-1)! }, { enabled: results && people.isSuccess && teams.isSuccess, sets: who !== null });
  const ticks = useTicks();
  const copied = useCopied(me.workspaceId);
  /** What each copy saves, kept until it worked, so trying again never makes a second one. */
  const made = useRef(new Map<string, { of: unknown; save: DaySave }>());
  /** The second tap of a double tap comes before the page is drawn again, so the state alone is too late. */
  const busy = useRef(false);
  const [placing, setPlacing] = useState(false);
  const [open, setOpen] = useState<'templates' | 'keep' | 'program' | 'when' | 'phase' | null>(null);
  const [adding, setAdding] = useState<Template | null>(null);

  /** The week that is on paper, and whose. */
  const [printed, setPrinted] = useState<string | null>(null);
  const paper = useRef<HTMLDivElement>(null);

  const failed = (e: unknown) => toast({ text: explain(e) });
  const go: Go = (next) => void navigate({ to: '/plan', search: { ...search, ...next }, replace: true });
  // What the chosen person or team sees: shared parts, and for a person also those of their teams.
  const mine = (p: Part, changed = own.data) => isTarget(p) || (who ? isFor(p, who, teams.data, changed) : p.user_id === null && p.team_id === null);
  const parts = (week.data ?? []).filter((p) => mine(p));
  const { tell, records } = useTold(me.userId, me.workspaceId, who, parts, unit);
  const last = (before.data ?? []).filter((p) => isTarget(p) && p.team_id === teamId && !p.own_day);
  /** Sections that another team shares with this one are copied there, or both copies would bring them. */
  const ofOthers = new Set((before.data ?? []).filter((p) => isTarget(p) && p.team_id !== teamId && !p.own_day).map((p) => p.team_id));
  const sharing = teams.data?.filter((t) => ofOthers.has(t.id)).map((t) => t.name) ?? [];
  // The list of teams has no archived ones.
  const sharedBy = ofOthers.size > sharing.length ? [...sharing, 'a team you archived'] : sharing;
  const loads = loadsOn(parts, days);
  const load = totalOf(loads);
  const loadBefore = totalOf(loadsOn((before.data ?? []).filter((p) => mine(p, ownBefore.data)), days.map((d) => addDays(d, -7))));
  const target = { user_id: who, team_id: teamId };
  const phases = usePhases(me);
  const phaseOf = (d: string) => phaseOn(phases.data ?? [], target, d, teams.data);
  const phase = phaseOf(day);
  const aim = aimOf(days, phaseOf);
  const own7 = parts.filter(isTarget);
  const chosen = parts.filter((p) => ticks.on?.has(p.id));
  // The boxes of a month are always there, so ticking starts with the first one.
  const ticking = month ? chosen.length > 0 : ticks.on !== null;
  const choices = choicesOf(me.userId, members, teams.data);
  const undo = (hide: string[]) => () => void saveDay.mutateAsync({ hide }).catch(failed);
  const different = who ? days.filter((d) => own.data?.has(ownDay(who, d))) : [];
  /** Nothing before the answers are here, because "Not done" would be a guess. */
  function wentIn(p: Part) {
    const { rows } = went;
    if (!results || !rows || !own.data) return null;
    if (who) return wentOf(p, who, rows, went.exercises, unit);
    const count = countDone(p, countedIn(p, members, rows, team?.people), rows, { teams: teams.data, ownDays: own.data });
    return p.day > today() && !count.done ? null : groupWent(count);
  }
  function programDay(p: Part) {
    const start = starts?.find((s) => s.id === p.start_id);
    const n = start?.first_day && dayOf({ ...start, stopped_on: null }, p.day);
    return n ? `Day ${n} of ${start.length}` : '';
  }
  /** What this person did or started, when that is known. */
  const theirs = (p: Part) => (results && who && went.rows ? asDone(p, who, went.rows, went.exercises) : p);
  const view: CardView = { phone, mixed: parts.some((p) => p.user_id !== null || p.team_id !== null), who: search.who, isTarget, canMove: (p) => canMove(p, target), theirs, team: teamId, teams: teams.data, best, body, unit, tell, ticks, exercises: layers.shows('exercises'), load: layers.shows('load'), forCoach: person?.role === 'coach', went: wentIn, programDay };

  const page = `${days[0]} ${keyOf(target)}`;
  /** Without their numbers the page would say percentages where they need kilograms. */
  const canPrint = !month && parts.length > 0 && people.isSuccess && (!who || (bests.isSuccess && !noBody && (records !== undefined || !parts.some(needsRecords))));
  function print() {
    flushSync(() => setPrinted(page));
    fit(paper.current!);
    window.print();
  }

  async function drop(id: string, d: string) {
    const part = parts.find((p) => p.id === id && canMove(p, target));
    if (!part || part.day === d) return;
    try {
      const [place] = await placesAfter(me.workspaceId, [part], daysBetween(part.day, d));
      await change.mutateAsync({ id, patch: { day: d, position: place!.position } });
      toast({ text: `${titleOf(part)} moved to ${weekday(d)}`, undo: () => change.mutate({ id, patch: { day: part.day, position: part.position } }, { onError: failed }) });
    } catch (e) {
      if (e instanceof Said) toast({ text: e.message });
      else failed(e);
    }
  }
  /** Copies sections into the open plan, from a day on. `of` tells one copy from the next. */
  async function place(of: unknown, sections: Loose[], first: string, said: string) {
    if (busy.current) return;
    busy.current = true;
    setPlacing(true);
    const key = `${said} ${first} ${keyOf(target)}`;
    try {
      const old = made.current.get(key);
      const save = old?.of === of ? old!.save : await placeFor(me.workspaceId, sections, [target], first);
      made.current.set(key, { of, save });
      await saveDay.mutateAsync(save);
      made.current.delete(key);
      toast({ text: said, undo: undo(save.parts!.map((p) => p.id)) });
    } catch (e) {
      failed(e);
    }
    busy.current = false;
    setPlacing(false);
  }
  const onPaste = copied && !ticking ? (d: string) => void place(copied, copied.sections, d, `${many(copied.sections.length, 'section')} pasted`) : undefined;
  const onCopyLast = !month && last.length > 0 && (() => void place('last week', loosen(last, addDays(days[0]!, -7), true), days[0]!, `Last week is copied${sharedBy.length ? `, without what ${inWords(sharedBy)} ${sharedBy.length > 1 ? 'share' : 'shares'}` : ''}`));
  const loadLine = !month && layers.shows('load') && (load !== null || aim) && <LoadLine load={load} before={loadBefore} aim={aim} />;
  const onAdd = () => setOpen('templates');
  const phaseLine = !month && <PhaseLine days={days} phaseOf={phaseOf} goal={who !== null && { ws: me.workspaceId, person: who }} />;
  const see = <button type="button" className={`${phone ? 'see small' : 'chip'} see-beside`} aria-expanded={Boolean(search.beside)} onClick={() => go({ beside: search.beside ? undefined : 'results' })}><span>{person?.role === 'client' ? `See ${person.name}` : 'See results'}</span></button>;
  const name = person?.user_id === me.userId ? 'you do' : `${(person ?? team)?.name} does`;
  const empty = (
    <div className="empty">
      <p className="muted">{person || team ? `Write what ${name} this week.` : 'Write what all clients do this week, or pick a team or one person above.'}</p>
      <div className="wrap">
        {onCopyLast && <button type="button" className="btn" aria-disabled={placing} onClick={onCopyLast}><Icon name="copy" size={20} />Copy last week here</button>}
        <button type="button" className="btn quiet" onClick={onAdd}><Icon name="library" size={20} />From your library</button>
      </div>
    </div>
  );

  return (
    <>
      <PlanHead day={day} month={month} go={go} onView={(v) => { ticks.stop(); go({ view: v === 'month' ? 'month' : undefined }); }} layers={layers}
        actions={{ onSelect: !month && parts.length > 0 && !ticks.on && (() => { ticks.start(); if (phone) focusSoon('.plan-head .btn'); }), onAdd, onKeep: !month && own7.length > 0 && (() => setOpen('keep')), onProgram: !month && own7.length > 0 && (() => setOpen('program')), onCopyLast,
          onWhen: !view.forCoach && (() => setOpen('when')), when: rules.data && ruleWords(ruleNow(rules.data, target, teams.data)),
          onPhase: () => setOpen('phase'), phase: phase ? `${phase.name}, ${many(lengthOf(phase), 'week')}` : who || teamId ? undefined : 'For a team or one person', onPrint: canPrint && print, hides: parts.some((p) => isHidden(p)) }}
        loading={[week, before, own, ownBefore, teams, rules].some((q) => q.isPending)}
        ticked={ticking ? { count: chosen.length ? countOf(chosen, month).split(', ')[0]! : 'Tick sections', onStop: ticks.stop } : null}
        load={loadLine} see={see} />
      <div className="beside">
        <div>
          <GroupedPeople all={choices} who={who} team={teamId} me={me.userId} teams={teams.data ?? []} onPick={(c) => go({ who: c.target.user_id ?? c.target.team_id ?? undefined })} />
          {phone && (parts.length > 0 || members.some((m) => m.role === 'client')) && <div className="about-week"><div>{phaseLine}{loadLine}</div>{see}</div>}
          {results && went.isError && <p className="muted detail" role="alert">The results didn't load. <button type="button" className="see small" onClick={went.refetch}>Try again</button></p>}
          {!month && different.length > 0 && <p className="muted detail" style={{ marginBottom: 16 }}>{inWords(different.map(weekday))} {different.length > 1 ? 'are' : 'is'} different from the shared plan.</p>}
          {!month && week.isSuccess && !parts.length && <FirstSteps day={day} />}
          {week.isError || people.isError || teams.isError || own.isError ? <Failed retry={() => { void week.refetch(); void people.refetch(); void teams.refetch(); void own.refetch(); }} />
            : month ? (week.isPending ? <Loading /> : <Month day={day} parts={parts} view={view} phaseOf={phaseOf} onPaste={onPaste} pasting={placing} />)
            : <Week day={search.day} days={days} parts={parts} loading={week.isPending} loads={loads} view={view} phase={!phone && phaseLine} phaseOf={phaseOf} onPaste={onPaste} pasting={placing} onDrop={(id, d) => void drop(id, d)} empty={empty} />}
        </div>
        {search.beside && <Beside day={day} month={month} person={person} team={team} tab={search.beside} onTab={(beside) => go({ beside })} onClose={() => go({ beside: undefined })} />}
      </div>
      {!month && printed === page && <Print ref={paper} name={(person ?? team)?.name ?? 'All clients'} days={days} parts={parts} tell={tell} best={best} body={body} unit={unit} />}
      {ticking && <SelectionBar chosen={chosen} month={month} to={target} choices={choices} onStop={ticks.stop} />}
      {copied && !ticking && <WordsBar words={`${many(copied.sections.length, 'section')} copied. Paste ${copied.sections.length > 1 ? 'them' : 'it'} on any day`} action="Clear" onAct={() => setCopied(null)} />}
      {open === 'templates' && <TemplatesSheet kinds={['week', 'day', 'section']} onPick={(t) => { setAdding(t); setOpen(null); }} onClose={() => setOpen(null)} />}
      {open === 'keep' && <SaveTemplate kind="week" parts={loosen(own7, days[0]!)} name="" onClose={() => setOpen(null)} />}
      {open === 'program' && <ProgramForm title="Make a program" button="Make the program" start={NEW} parts={loosen(own7, days[0]!)} onSaved={(id) => void navigate({ to: '/programs/$id', params: { id } })} onClose={() => setOpen(null)} />}
      {open === 'when' && <PublishSheet to={target} name={(person ?? team)?.name} onClose={() => setOpen(null)} />}
      {open === 'phase' && <PhaseSheet to={target} name={(person ?? team)?.name} day={day} onClose={() => setOpen(null)} />}
      {adding && (
        <SendSheet verb="Add" what={adding.name} sections={adding.parts} first={adding.kind === 'week' ? days[0]! : day} to={[target]} choices={choices}
          onSent={(text, back) => toast({ text, undo: undo(back.hide!) })} onClose={() => setAdding(null)} />
      )}
    </>
  );
}
