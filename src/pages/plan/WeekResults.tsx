import { useState } from 'react';
import { usePeople, useTeams, type Person, type Team } from '../../lib/data.ts';
import { useTold } from '../../lib/history.ts';
import { today, weekday, weekOf } from '../../lib/days.ts';
import { countedIn, countOf, didOf, groupWent } from '../../lib/done.ts';
import { asDone, liftLines, onlyOnce, wentOf } from '../../lib/result.ts';
import { bestLogged, canRank, loggedText, mainOf, moreText, stoppedText, wasStopped } from '../../lib/scores.ts';
import { useBody } from '../../lib/social.ts';
import { didVersion, versionName } from '../../lib/versions.ts';
import { bestOf, useOwnDays, useParts, useRows, useWent } from '../../lib/training.ts';
import { ENERGY, FEEL, isFor, inPlanOf, letterOf, ownDay, titleOf, type Feedback, type Part } from '../../lib/workout.ts';
import { Mark } from '../../ui/Mark.tsx';
import { Failed, Loading } from '../../ui/State.tsx';
import { Went } from '../../ui/Went.tsx';
import { ResultSheet } from '../ResultSheet.tsx';
import { useMember } from '../Shell.tsx';
import './results.css';

type Open = { part: Part; letter: string };
/** The days beside the plan: the latest first, and nothing about days to come unless someone was early. */
const soFar = (days: string[], early: (day: string) => boolean) => days.filter((d) => d <= today() || early(d)).toReversed();
const dayName = (day: string) => (day === today() ? `Today, ${weekday(day)}` : weekday(day));

/** What was said about a day. */
export function Said({ said }: { said: Feedback }) {
  return (
    <div className="said">
      <p className="detail"><b>{FEEL[said.feel - 1]}</b>, energy {ENERGY[said.energy - 1]!.toLowerCase()}{said.pain && <span className="hurt">Pain: {said.pain.toLowerCase()}</span>}</p>
      {said.note && <p>{said.note}</p>}
    </div>
  );
}

/** The week of one person, planned against done, with what they said. Every section opens its results. `latest` is for a place beside the plan. */
export function PersonResults({ person, day, latest = false }: { person: Person; day: string; latest?: boolean }) {
  const me = useMember();
  const { workspaceId: ws, settings: { unit } } = me;
  const id = person.user_id;
  const days = weekOf(day);
  const range = { user: id, from: days[0]!, to: days[6]! };
  const week = useParts(ws, range.from, range.to);
  const teams = useTeams(ws);
  const own = useOwnDays(ws, range.from, range.to);
  const went = useWent(me.userId, ws, range);
  const feedback = useRows('feedback', me.userId, ws, range);
  const bests = useRows('best_lifts', me.userId, ws, { user: null });
  const body = useBody(ws, id).data;
  const { tell } = useTold(me.userId, ws, id, week.data ?? [], unit);
  const [open, setOpen] = useState<Open | null>(null);
  const queries = [week, teams, own, feedback, bests];
  if (went.isError || queries.some((q) => q.isError && !q.data)) return <Failed retry={() => { went.refetch(); queries.forEach((q) => void q.refetch()); }} />;
  const { rows } = went;
  if (!rows || queries.some((q) => q.isPending)) return <Loading />;

  const about = { best: bestOf(bests.data, id), unit, body };
  const parts = week.data!.filter((p) => isFor(p, id, teams.data, own.data)).map(tell);
  const saidOn = (d: string) => feedback.data!.find((f) => f.day === d);
  const busy = days.filter((d) => parts.some((p) => p.day === d) || saidOn(d));
  const shown = latest ? soFar(busy, (d) => parts.some((p) => p.day === d && ['done', 'started'].includes(didOf(p, id, rows)))) : busy;
  if (!shown.length) return <p className="muted">{busy.length ? 'No results yet. They show up here from the first day of this week on.' : 'Nothing planned this week.'}</p>;
  return (
    <div className="days">
      {shown.map((d) => (
        <article key={d}>
          <h3>{latest ? dayName(d) : weekday(d)}{own.data!.has(ownDay(id, d)) && <span className="muted detail">, only for them</span>}</h3>
          {parts.filter((p) => p.day === d).map((p, n) => {
            const log = rows.logs.find((l) => l.part_id === p.id);
            const lifts = liftLines(asDone(p, id, rows, went.exercises), id, rows, about);
            const { did, text } = onlyOnce(wentOf(p, id, rows, went.exercises, unit), lifts, log ? loggedText(log, unit) : '');
            const lines = [didVersion(p, { log, sets: rows.sets }), ...lifts, ...(log ? [moreText(log, unit).join(', ')] : [])].filter(Boolean);
            return <ResultCard key={p.id} part={p} letter={letterOf(n)} plain={did === 'missed' || did === 'open'} lines={lines} onOpen={setOpen}><Went did={did} text={text} /></ResultCard>;
          })}
          {saidOn(d) && <Said said={saidOn(d)!} />}
        </article>
      ))}
      {open && <ResultSheet {...open} person={id} onClose={() => setOpen(null)} />}
    </div>
  );
}

const average = (all: number[]) => all.reduce((n, v) => n + v, 0) / all.length;
/** More names than this say less than the count does. */
const NAMES = 3;

/** The week of a team or of everyone: how many finished each section, who didn't and the best score. */
export function GroupResults({ team, day }: { team: Team | null; day: string }) {
  const me = useMember();
  const { workspaceId: ws, settings: { unit } } = me;
  const days = weekOf(day);
  const range = { user: null, from: days[0]!, to: days[6]! };
  const people = usePeople(ws);
  const week = useParts(ws, range.from, range.to);
  const teams = useTeams(ws);
  const own = useOwnDays(ws, range.from, range.to);
  const went = useWent(me.userId, ws, range);
  const feedback = useRows('feedback', me.userId, ws, range);
  const [open, setOpen] = useState<Open | null>(null);
  const queries = [people, week, teams, own, feedback];
  if (went.isError || queries.some((q) => q.isError && !q.data)) return <Failed retry={() => { went.refetch(); queries.forEach((q) => void q.refetch()); }} />;
  const { rows } = went;
  if (!rows || queries.some((q) => q.isPending)) return <Loading />;

  const { members } = people.data!;
  const nameOf = (id: string) => (id === me.userId ? 'you' : (members.find((m) => m.user_id === id)?.name ?? ''));
  const parts = week.data!.filter((p) => p.user_id === null && (p.team_id === null || inPlanOf(p, { user_id: null, team_id: team?.id ?? null })));
  const counts = new Map(parts.map((p) => [p.id, countOf(p, countedIn(p, members, rows, team?.people), rows, { teams: teams.data, ownDays: own.data })]));
  const busy = days.filter((d) => parts.some((p) => p.day === d));
  const shown = soFar(busy, (d) => parts.some((p) => p.day === d && counts.get(p.id)!.done > 0));
  if (!shown.length) return <p className="muted">{busy.length ? 'No results yet. They show up here from the first day of this week on.' : 'Nothing planned this week.'}</p>;

  function linesOf(p: Part) {
    const { people: all, done } = counts.get(p.id)!;
    const logs = rows!.logs.filter((l) => l.part_id === p.id && all.some((x) => x.id === l.user_id) && mainOf(l)?.kind === p.score);
    // People who did different versions can't be compared.
    const { score } = p;
    const versions = canRank(score) ? [...new Set(logs.map((l) => versionName(p, l)))].map((name) => ({ name, best: bestLogged(score, p.better, logs.filter((l) => versionName(p, l) === name))! })) : [];
    const started = all.filter((x) => x.did === 'started').map((x) => nameOf(x.id));
    const open = all.filter((x) => x.did === 'open' || x.did === 'missed').map((x) => nameOf(x.id));
    const left = started.length + open.length;
    return [
      ...versions.map(({ name, best }) => `Best ${loggedText(best, unit)}, ${nameOf(best.user_id)}${name && `, ${name}`}${wasStopped(best) ? `. ${stoppedText(p, best)}` : ''}`),
      (done > 0 || started.length > 0) && left > 0 && left <= NAMES && [started.length && `Started: ${started.join(', ')}`, open.length && `${p.day < today() ? 'Not done' : 'Not yet'}: ${open.join(', ')}`].filter(Boolean).join('. '),
    ].filter((l) => typeof l === 'string');
  }
  return (
    <div className="days">
      {shown.map((d) => {
        const on = parts.filter((p) => p.day === d);
        const ids = new Set(on.flatMap((p) => counts.get(p.id)!.people.map((x) => x.id)));
        const felt = feedback.data!.filter((f) => f.day === d && ids.has(f.user_id));
        return (
          <article key={d}>
            <h3>{dayName(d)}</h3>
            {on.map((p, n) => {
              const count = counts.get(p.id)!;
              return <ResultCard key={p.id} part={p} letter={letterOf(n)} plain={!count.done} lines={linesOf(p)} onOpen={setOpen}><Went {...groupWent(count)} /></ResultCard>;
            })}
            {felt.length > 0 && <p className="muted detail">{FEEL[Math.round(average(felt.map((f) => f.feel))) - 1]}, energy {ENERGY[Math.round(average(felt.map((f) => f.energy))) - 1]!.toLowerCase()}{felt.length > 1 && ' on average'}</p>}
          </article>
        );
      })}
      {open && <ResultSheet {...open} among={team?.people} onClose={() => setOpen(null)} />}
    </div>
  );
}

type CardProps = { part: Part; letter: string; /** Nobody did anything in it. */ plain: boolean; lines: string[]; onOpen: (open: Open) => void; children: React.ReactNode };
const ResultCard = ({ part, letter, plain, lines, onOpen, children }: CardProps) => (
  <button type="button" className={`did ${plain ? 'not' : part.kind}`} aria-haspopup="dialog" onClick={() => onOpen({ part, letter })}>
    <b><Mark>{letter}</Mark>{titleOf(part)}</b>
    {lines.map((l) => <span key={l} className="detail">{l}</span>)}
    {children}
  </button>
);
