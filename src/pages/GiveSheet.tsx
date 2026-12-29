import { useState } from 'react';
import { usePeople } from '../lib/data.ts';
import { addDays, dayMonth, today, weekday, weekName } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { useLabels } from '../lib/labels.ts';
import { runwayOf } from '../lib/needs.ts';
import { useStartActions, useStarts } from '../lib/programHooks.ts';
import { dayLine, lengthText, stateOf, type Program } from '../lib/programs.ts';
import { NO_PLAN, useReach } from '../lib/reach.ts';
import { Icon } from '../ui/Icon.tsx';
import { Segment } from '../ui/Segment.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading, NoneFits } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { FEW, findChoices, keyOf } from './plan/choices.ts';
import { ChoiceFace, FindField } from './plan/People.tsx';
import { useMember } from './Shell.tsx';

type Props = { program: Pick<Program, 'id' | 'name' | 'length'>; onClose: () => void };
/** Gives a program to people, who pick the first day unless the coach does. */
export function GiveSheet({ program, onClose }: Props) {
  return <Sheet label={`Give ${program.name} to`} onClose={onClose}><SheetHead title="Give to" /><Form program={program} /></Sheet>;
}
const many = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

function Form({ program }: Omit<Props, 'onClose'>) {
  const me = useMember();
  const { workspaceId: ws } = me;
  const close = useClose();
  const toast = useToast();
  const people = usePeople(ws);
  const labels = useLabels(ws);
  const reach = useReach(ws);
  const starts = useStarts(ws, null);
  const { give } = useStartActions(ws);
  const [ticked, setTicked] = useState(new Set<string>());
  const [text, setText] = useState('');
  const [who, setWho] = useState<'they' | 'date'>('they');
  const [first, setFirst] = useState(today());
  const queries = [people, labels, reach, starts];
  if (queries.some((q) => q.isError && !q.data)) return <Failed retry={() => queries.forEach((q) => void q.refetch())} />;
  if (!people.data || !labels.data || !reach.data || !starts.data) return <Loading />;

  const all = people.data.members.filter((m) => m.role === 'client' || m.user_id === me.userId).map((m) => ({ target: { user_id: m.user_id, team_id: null }, name: m.user_id === me.userId ? 'Me' : m.name, ...(m.user_id === me.userId && { person: m.name }) }));
  const found = findChoices(all, text);
  const groups = labels.data.map((l) => ({ ...l, people: l.people.filter((p) => all.some((c) => c.target.user_id === p)) })).filter((l) => l.people.length);
  const flip = (ids: string[]) => setTicked((old) => { const next = new Set(old); const off = ids.every((id) => next.has(id)); for (const id of ids) if (off) next.delete(id); else next.add(id); return next; });
  /** What they have of this program, or else how far their plan goes. */
  function aboutOf(id: string): string {
    const theirs = starts.data!.findLast((s) => s.user_id === id && s.program_id === program.id && ['given', 'ahead', 'running'].includes(stateOf(s)));
    if (theirs) return stateOf(theirs) === 'given' ? "Has it, and hasn't started" : `Has it now. ${dayLine(theirs)}`;
    return id === me.userId ? 'Your own training' : runwayOf(reach.data!.get(id) ?? NO_PLAN).words;
  }
  const last = addDays(first, program.length - 1);
  const send = () => give.mutate({ program: program.id, people: [...ticked], first: who === 'date' ? first : null }, {
    onSuccess: () => { toast({ text: who === 'date' ? `${program.name} starts on ${dayMonth(first)} for ${many(ticked.size)}` : `${many(ticked.size)} can start ${program.name} now` }); close(); },
  });
  return (
    <div className="stack">
      <p className="muted detail">{program.name}, {lengthText(program.length)}</p>
      {groups.length > 0 && (
        <div className="chips give-labels" role="group" aria-label="Labels">
          {groups.map((l) => <button key={l.id} type="button" className="chip" aria-pressed={l.people.every((p) => ticked.has(p))} onClick={() => flip(l.people)}><span>{l.name}, {l.people.length}</span></button>)}
        </div>
      )}
      {all.length > FEW && <FindField text={text} onText={setText} />}
      <div className="rows send-to" role="group" aria-label="People">
        {found.map((c) => {
          const id = keyOf(c.target);
          return (
            <button key={id} type="button" className="row" role="checkbox" aria-checked={ticked.has(id)} onClick={() => flip([id])}>
              <span><b>{c.name}</b><span className="muted detail">{aboutOf(id)}</span></span><ChoiceFace {...c} /><span className="check"><Icon name="check" size={16} /></span>
            </button>
          );
        })}
        {!found.length && <NoneFits what="person" all="people" onAll={() => setText('')} />}
      </div>
      <Segment label="First day" options={[{ value: 'they', name: 'They pick the day' }, { value: 'date', name: 'On a date' }]} value={who} onChange={setWho} />
      {who === 'they' ? <p className="muted detail">They see a card on their first screen and choose Day 1.</p> : (
        <>
          <div className="between"><b>{weekName(first)}</b><WeekArrows day={first} onPick={setFirst} /></div>
          <WeekStrip day={first} kinds={() => []} onPick={setFirst} />
          <p className="muted detail" aria-live="polite">Day 1 is on {weekday(first)} {dayMonth(first)}{first < today() ? ', which is in the past' : ''}. The last day is {weekday(last)} {dayMonth(last)}.</p>
        </>
      )}
      {give.isError && <p className="alert detail" role="alert">{explain(give.error)}</p>}
      <button type="button" className="btn wide tall" disabled={give.isPending || !ticked.size} onClick={send}>{give.isPending ? 'Giving' : ticked.size ? `Give to ${many(ticked.size)}` : 'Give'}</button>
    </div>
  );
}
