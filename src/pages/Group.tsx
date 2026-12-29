import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTeams } from '../lib/data.ts';
import { addDays, dayMonth, today, weekday } from '../lib/days.ts';
import { calm } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { formatOf } from '../lib/format.ts';
import { useRanking, type RankedVersion } from '../lib/ranking.ts';
import { betterOf, byImproved, canRank, headOf, loggedText, sinceText, wasStopped, type Kind } from '../lib/scores.ts';
import { useOwnDays, usePart, useParts } from '../lib/training.ts';
import type { Unit } from '../lib/units.ts';
import { MAIN, versionsOf } from '../lib/versions.ts';
import { clock, isFor, type Part } from '../lib/workout.ts';
import { Corner } from '../ui/Corner.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Segment } from '../ui/Segment.tsx';
import { Failed } from '../ui/State.tsx';
import { Waiting } from '../ui/Waiting.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

const BACK = 28;
/** Under a name: how it changed since the last time, or when the limit stopped them. */
const aboutOf = (part: Part, r: RankedVersion, unit: Unit) => {
  if (!wasStopped(r)) return r.before ? sinceText(r.score as Kind, r, r.before, unit) : '';
  const cap = formatOf(part)?.cap;
  return cap ? `Stopped at ${clock(cap * 60)}` : 'Stopped by the limit';
};

/** The results of everyone who did the same section, for any score that can be ranked. */
export function Group() {
  const me = useMember();
  const { unit } = me.settings;
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/group' });
  const from = addDays(today(), -BACK);
  const parts = useParts(me.workspaceId, from, today());
  const teams = useTeams(me.workspaceId);
  const own = useOwnDays(me.workspaceId, from, today());
  const [improved, setImproved] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const toast = useToast();

  const ranked = (parts.data ?? []).filter((p) => canRank(p.score) && p.user_id === null && (me.role === 'coach' || isFor(p, me.userId, teams.data, own.data)));
  const older = usePart(search.part, parts.isSuccess && !parts.data.some((p) => p.id === search.part));
  if (older.data && canRank(older.data.score) && older.data.user_id === null) ranked.unshift(older.data);
  const wanted = ranked.findIndex((p) => p.id === search.part);
  const at = wanted < 0 ? ranked.length - 1 : wanted;
  const part = ranked[at];
  const ranking = useRanking(part);
  const all = ranking.data ?? [];
  const mine = all.find((r) => r.user_id === me.userId);
  // The ones the coach took away since still have results.
  const written = part ? versionsOf(part) : [];
  const versions = [...written, ...new Map(all.filter((r) => !written.some((v) => v.id === r.version)).map((r) => [r.version, { id: r.version, name: r.version_name || 'Another version' }])).values()];
  const [first] = versions.filter((v) => all.some((r) => r.version === v.id));
  const shownVersion = versions.some((v) => v.id === version) ? version! : (mine?.version ?? first?.id ?? MAIN);
  const same = all.filter((r) => r.version === shownVersion);
  const levels = [...new Set(same.map((r) => r.level))].sort();
  const shownLevel = levels.includes(level ?? 0) ? level! : mine && levels.includes(mine.level) ? mine.level : (levels[0] ?? 1);
  const inLevel = same.filter((r) => r.level === shownLevel);
  const rows = improved && part && canRank(part.score) ? byImproved(part.score, part.better, inLevel) : inLevel;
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
  const go = (id: string) => { setVersion(null); setLevel(null); void navigate({ to: '/group', search: { part: id }, replace: true }); };
  if (!part) {
    return (
      <div className="narrow">
        <div className="head"><h1>Group</h1><Corner /></div>
        <div className="empty"><h2>Nothing to compare yet</h2><p className="muted">When everyone does the same workout with a score, the results show up here.</p></div>
      </div>
    );
  }
  const together = part.also_teams?.length ? [part.team_id, ...part.also_teams].flatMap((id) => teams.data!.find((t) => t.id === id)?.name ?? []) : [];
  return (
    <div className="narrow">
      <div className="head"><h1>{part.name}</h1><Corner /></div>
      <div className="between under">
        <p className="muted">{part.day === today() ? 'Today' : `${weekday(part.day)}, ${dayMonth(part.day)}`}. {headOf(part)}.{together.length > 1 && ` ${together.slice(0, -1).join(', ')} and ${together.at(-1)}.`}</p>
        <span className="tools">
          <button type="button" className="ic" aria-label="The one before" disabled={at === 0} onClick={() => go(ranked[at - 1]!.id)}><Icon name="left" /></button>
          <button type="button" className="ic" aria-label="The one after" disabled={at === ranked.length - 1} onClick={() => go(ranked[at + 1]!.id)}><Icon name="right" /></button>
        </span>
      </div>
      {versions.length > 1 && <Segment label="Version" options={versions.map((v) => ({ value: v.id, name: v.name }))} value={shownVersion} onChange={setVersion} />}
      {levels.length > 1 && <Segment label="Level" options={levels.map((l) => ({ value: l, name: `Level ${l}` }))} value={shownLevel} onChange={setLevel} />}
      {rows.length > 0 && (
        <div className="wrap order" role="group" aria-label="Order">
          <button type="button" aria-pressed={!improved} onClick={() => setImproved(false)}>{part.score === 'time' && betterOf(part) === 'less' ? 'Fastest' : 'Best first'}</button>
          <button type="button" aria-pressed={improved} onClick={() => setImproved(true)}>Most improved</button>
        </div>
      )}
      {ranking.isError && !ranking.data ? <Failed retry={() => void ranking.refetch()} /> : ranking.isPending ? <Waiting of={[ranking]} /> : !rows.length ? (
        <div className="empty"><h2>No results yet</h2><p className="muted">{all.length ? 'Nobody did this version.' : 'Be the first. Save yours in the workout and it shows up here.'}</p></div>
      ) : (
        <ol className="places" ref={list}>
          {rows.map((r) => {
            const self = r.user_id === me.userId;
            const about = improved ? sinceText(part.score as Kind, r, r.before, unit) : aboutOf(part, r, unit);
            return (
              <li key={r.user_id} data-id={r.user_id} className={self ? 'engine' : ''}>
                <span className="muted detail">{r.place}</span>
                <Face name={r.name} className={self ? 'paper' : undefined} />
                <span className="who"><b>{self ? 'You' : r.name}</b>{about && <span className="muted detail">{about}</span>}</span>
                <b>{loggedText(r, unit)}</b>
                <button type="button" className="cheer" aria-pressed={r.cheered} disabled={self} aria-label={self ? `${r.cheers} cheers for you` : `Cheer for ${r.name}, ${r.cheers} so far`}
                  onClick={() => ranking.cheer.mutate({ person: r.user_id, on: !r.cheered }, { onError: (e) => toast({ text: explain(e) }) })}>
                  <Icon name="cheer" size={20} /><span>{r.cheers || ''}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {me.settings.hidden && mine && <p className="muted detail">Only you see your result. You can change that in You.</p>}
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
