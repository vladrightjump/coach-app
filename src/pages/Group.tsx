import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTeams } from '../lib/data.ts';
import { addDays, dayMonth, today, weekday } from '../lib/days.ts';
import { calm } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { useGroup } from '../lib/social.ts';
import { useOwnDays, usePart, useParts } from '../lib/training.ts';
import { clock, isFor, ranked, type Order } from '../lib/workout.ts';
import { Corner } from '../ui/Corner.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Segment } from '../ui/Segment.tsx';
import { Failed } from '../ui/State.tsx';
import { Waiting } from '../ui/Waiting.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

const BACK = 28;
const change = (by: number | null) => (by === null ? 'First time' : by === 0 ? 'Same time' : `${Math.abs(by) < 60 ? `${Math.abs(by)} s` : clock(Math.abs(by))} ${by > 0 ? 'faster' : 'slower'}`);

/** Times of everyone who did the same timed part. */
export function Group() {
  const me = useMember();
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/group' });
  const from = addDays(today(), -BACK);
  const parts = useParts(me.workspaceId, from, today());
  const teams = useTeams(me.workspaceId);
  const own = useOwnDays(me.workspaceId, from, today());
  const [order, setOrder] = useState<Order>('fastest');
  const [level, setLevel] = useState<number | null>(null);
  const toast = useToast();

  const timed = (parts.data ?? []).filter((p) => p.score === 'time' && p.user_id === null && (me.role === 'coach' || isFor(p, me.userId, teams.data, own.data)));
  const older = usePart(search.part, parts.isSuccess && !parts.data.some((p) => p.id === search.part));
  if (older.data?.score === 'time' && older.data.user_id === null) timed.unshift(older.data);
  const wanted = timed.findIndex((p) => p.id === search.part);
  const at = wanted < 0 ? timed.length - 1 : wanted;
  const part = timed[at];
  const group = useGroup(part?.id);
  const levels = [...new Set((group.data ?? []).map((p) => p.level))].sort();
  const mine = group.data?.find((p) => p.user_id === me.userId)?.level;
  const shown = levels.includes(level ?? 0) ? level! : (mine ?? levels[0] ?? 1);
  const rows = ranked((group.data ?? []).filter((p) => p.level === shown), order);
  const list = useFlip(rows.map((r) => r.user_id).join());

  const reads = [parts, teams, own];
  const failed = reads.some((q) => q.isError && !q.data);
  if (failed || (older.isPending && older.fetchStatus !== 'idle') || reads.some((q) => q.isPending)) {
    return (
      <div className="narrow">
        <div className="head"><h1>Group</h1><Corner /></div>
        {failed ? <Failed retry={() => reads.forEach((q) => void q.refetch())} /> : <Waiting of={[...reads, older]} />}
      </div>
    );
  }
  const go = (id: string) => void navigate({ to: '/group', search: { part: id }, replace: true });
  if (!part) {
    return (
      <div className="narrow">
        <div className="head"><h1>Group</h1><Corner /></div>
        <div className="empty"><h2>No times yet</h2><p className="muted">When everyone does the same workout against the clock, the times show up here.</p></div>
      </div>
    );
  }
  return (
    <div className="narrow">
      <div className="head"><h1>{part.name}</h1><Corner /></div>
      <div className="between under">
        <p className="muted">{part.day === today() ? 'Today' : `${weekday(part.day)}, ${dayMonth(part.day)}`}, for time</p>
        <span className="tools">
          <button type="button" className="ic" aria-label="The one before" disabled={at === 0} onClick={() => go(timed[at - 1]!.id)}><Icon name="left" /></button>
          <button type="button" className="ic" aria-label="The one after" disabled={at === timed.length - 1} onClick={() => go(timed[at + 1]!.id)}><Icon name="right" /></button>
        </span>
      </div>
      {levels.length > 1 && <Segment label="Level" options={levels.map((l) => ({ value: l, name: `Level ${l}` }))} value={shown} onChange={setLevel} />}
      <div className="wrap order" role="group" aria-label="Order">
        <button type="button" aria-pressed={order === 'fastest'} onClick={() => setOrder('fastest')}>Fastest</button>
        <button type="button" aria-pressed={order === 'improved'} onClick={() => setOrder('improved')}>Most improved</button>
      </div>
      {group.isError ? <Failed retry={() => void group.refetch()} /> : group.isPending ? <Waiting of={[group]} /> : !rows.length ? (
        <div className="empty"><h2>No times yet</h2><p className="muted">Be the first. Save your time in the workout and it shows up here.</p></div>
      ) : (
        <ol className="places" ref={list}>
          {rows.map((p) => {
            const self = p.user_id === me.userId;
            const who = self ? 'You' : p.name;
            return (
              <li key={p.user_id} data-id={p.user_id} className={self ? 'engine' : ''}>
                <span className="muted detail">{p.place}</span>
                <Face name={p.name} className={self ? 'paper' : undefined} />
                <b>{who}</b>
                <span className={order === 'fastest' ? '' : 'detail'}>{order === 'fastest' ? clock(p.seconds) : change(p.better_by)}</span>
                <button type="button" className="cheer" aria-pressed={p.cheered} disabled={self} aria-label={self ? `${p.cheers} cheers for you` : `Cheer for ${p.name}, ${p.cheers} so far`}
                  onClick={() => group.cheer.mutate({ person: p.user_id, on: !p.cheered }, { onError: (e) => toast({ text: explain(e) }) })}>
                  <Icon name="cheer" size={20} /><span>{p.cheers || ''}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {me.settings.hidden && mine !== undefined && <p className="muted detail">Only you see your time. You can change that in You.</p>}
    </div>
  );
}

/** Rows slide to their new places when the order changes. */
function useFlip(key: string) {
  const list = useRef<HTMLOListElement>(null);
  const before = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const rows = [...(list.current?.children ?? [])] as HTMLElement[];
    const places = new Map(rows.map((r) => [r.dataset.id!, r.offsetTop]));
    for (const row of calm() ? [] : rows) {
      const old = before.current.get(row.dataset.id!);
      if (old !== undefined && old !== row.offsetTop) row.animate([{ transform: `translateY(${old - row.offsetTop}px)` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }
    before.current = places;
  }, [key]);
  return list;
}
