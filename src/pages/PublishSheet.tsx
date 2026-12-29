import { useState } from 'react';
import { useTeams, type Team } from '../lib/data.ts';
import { addDays, dayMonth, monday, today, weekday } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { useRuleActions, useRules } from '../lib/publish.ts';
import type { Target } from '../lib/spread.ts';
import { hourOf, nextShow, ruleFor, ruleWords, showsAt, whenWords, type Mode, type Rule } from '../lib/when.ts';
import { Icon } from '../ui/Icon.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';
import './publish.css';

/** The day itself is saved as no days ahead. */
type Way = Mode | 'same_day';
const MODES: { mode: Way; name: string; about: string }[] = [
  { mode: 'at_once', name: 'At once', about: 'As soon as you save a day' },
  { mode: 'days_ahead', name: 'Some days ahead', about: 'Each day shows up before it comes' },
  { mode: 'same_day', name: 'On the day itself', about: 'Each day shows up that day, at an hour you choose' },
  { mode: 'week', name: 'A week at a time', about: 'The whole week shows up together' },
];
const WEEK = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i + 1), weekday(addDays(monday(today()), i))]));
const HOURS = Object.fromEntries(Array.from({ length: 24 }, (_, h) => [String(h), hourOf(h)]));

const nextMonday = () => addDays(monday(today()), 7);
const isOf = (r: Rule, t: Target) => r.user_id === t.user_id && r.team_id === t.team_id;
/** The rule that counts for someone: their own, or the one of their team or of everyone. */
export const ruleNow = (rules: Rule[], to: Target, teams: Team[] = []) => ruleFor(rules, to, nextMonday(), teams);

const wayOf = (rule: Rule | null | undefined): Way => (rule?.mode === 'days_ahead' && rule.days_ahead === 0 ? 'same_day' : (rule?.mode ?? 'at_once'));
/** The short name of what the usual rule does. Without a rule, people see a day at once. */
export const modeName = (rule: Rule | null) => MODES.find((m) => m.mode === wayOf(rule))!.name;

type Props = { to: Target; /** The name of the team or person. Nothing for everyone. */ name?: string; onClose: () => void };
/** Asks when people see what the coach wrote: everyone, a team or one person. */
export function PublishSheet(props: Props) {
  const me = useMember();
  const rules = useRules(me.workspaceId);
  const teams = useTeams(me.workspaceId);
  const failed = [rules, teams].filter((q) => q.isError && !q.data);
  return (
    <Sheet label="When they see it" onClose={props.onClose}>
      <SheetHead title="When they see it" />
      {failed.length ? <Failed retry={() => failed.forEach((q) => void q.refetch())} /> : !rules.data || !teams.data ? <Loading /> : <Form {...props} rules={rules.data} teams={teams.data} />}
    </Sheet>
  );
}

function Form({ to, name, rules, teams }: Props & { rules: Rule[]; teams: Team[] }) {
  const me = useMember();
  const close = useClose();
  const toast = useToast();
  const { save, remove } = useRuleActions(me);
  const own = rules.find((r) => isOf(r, to));
  const usual = ruleNow(rules.filter((r) => !isOf(r, to)), to, teams);
  const [start] = useState(own ?? usual);
  const [mode, setMode] = useState<Way>(wayOf(start));
  const [days, setDays] = useState(start?.days_ahead || 2);
  const [on, setOn] = useState(start?.weekday ?? 7);
  const [picked, setHour] = useState(start?.hour ?? null);
  // The evening before, or the morning of the day.
  const hour = picked ?? (mode === 'same_day' ? 6 : 18);
  const rule: Rule = { user_id: to.user_id, team_id: to.team_id, mode: mode === 'same_day' ? 'days_ahead' : mode, days_ahead: mode === 'days_ahead' ? days : mode === 'same_day' ? 0 : null, weekday: mode === 'week' ? on : null, hour: mode === 'at_once' ? null : hour };
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  const done = (text: string) => ({ onSuccess: () => { toast({ text }); close(); } });
  const hours = <Pick label="Hour" value={String(hour)} options={Object.keys(HOURS)} names={HOURS} shown={hourOf(hour)} onPick={(h) => setHour(Number(h))} />;
  return (
    <div className="stack when-form">
      <p className="muted detail">
        {!name ? 'For all clients. A team or a person can have their own.'
          : to.team_id ? `For the sections of ${name}, and for what you write for one person in it.`
          : `Only for sections you write for ${name}. Shared sections follow the rule of their team or of all clients.`}
        {name && !own && ` Now the usual one counts: ${ruleWords(usual).replace(/^./, (c) => c.toLowerCase())}.`}
      </p>
      <div className="modes" role="group" aria-label="When they see it">
        {MODES.map((m) => (
          <button key={m.mode} type="button" className="row" aria-pressed={mode === m.mode} onClick={() => setMode(m.mode)}>
            <span><b>{m.name}</b><span className="muted detail">{m.about}</span></span>{mode === m.mode && <Icon name="check" />}
          </button>
        ))}
      </div>
      {mode === 'days_ahead' && <div className="between"><b>Days ahead</b><Stepper label="days ahead" value={days} onChange={(n) => setDays(Math.round(n))} step={1} min={1} max={60} /></div>}
      {mode !== 'at_once' && (
        <div className="between"><b>{mode === 'week' ? 'Show it on' : 'Show it at'}</b>
          <span className="picks">{mode === 'week' && <Pick label="Day" value={String(on)} options={Object.keys(WEEK)} names={WEEK} shown={WEEK[on]} onPick={(d) => setOn(Number(d))} />}{hours}</span>
        </div>
      )}
      <p className="muted detail" aria-live="polite">{meaning(rule)}</p>
      {error && <p className="alert detail" role="alert">{explain(error)}</p>}
      <button type="button" className="btn wide" disabled={busy} onClick={() => { remove.reset(); save.mutate(rule, done('Saved')); }}>{save.isPending ? 'Saving' : 'Save'}</button>
      {name && own && <button type="button" className="btn quiet wide" disabled={busy} onClick={() => { save.reset(); remove.mutate(to, done(`The usual rule counts for ${name} again`)); }}>Use the usual</button>}
    </div>
  );
}

/** What the rule means for the days that come next. */
function meaning(rule: Rule): string {
  const now = new Date();
  if (rule.mode === 'at_once') return 'People see a day as soon as you save it.';
  const stays = ' What people see already stays visible.';
  if (rule.mode === 'days_ahead') {
    let day = today();
    while (showsAt(rule, day)! <= now) day = addDays(day, 1);
    return `${weekday(day)} ${dayMonth(day)} shows up ${whenWords(showsAt(rule, day)!)}.${stays}`;
  }
  const next = showsAt(rule, nextMonday())!;
  if (next > now) return `Next week shows up ${whenWords(next)}.${stays}`;
  return `Next week shows up at once, because ${WEEK[rule.weekday!]} at ${hourOf(rule.hour!)} is over. The week after shows up ${whenWords(nextShow(rule)!)}.${stays}`;
}
