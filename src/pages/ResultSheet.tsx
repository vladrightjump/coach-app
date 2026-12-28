import { useTold } from '../lib/history.ts';
import { usePeople, useTeams, type Person } from '../lib/data.ts';
import { dayMonth, today, weekday } from '../lib/days.ts';
import { countedIn, countOf, countText, DID_WORDS, type Did } from '../lib/done.ts';
import { asDone, resultOf, setRows } from '../lib/result.ts';
import { moreText, wasStopped } from '../lib/scores.ts';
import { useBody } from '../lib/social.ts';
import { didVersion } from '../lib/versions.ts';
import { bestOf, useOwnDays, useRows, useWent } from '../lib/training.ts';
import { isLogged, ownDay, prescription, titleOf, type Part } from '../lib/workout.ts';
import { Face } from '../ui/Face.tsx';
import { FormatLine } from '../ui/FormatLine.tsx';
import { PagedSheet, usePages } from '../ui/PagedSheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { Went } from '../ui/Went.tsx';
import { Comments } from './Comments.tsx';
import { Said } from './plan/WeekResults.tsx';
import './plan/results.css';
import { useMember } from './Shell.tsx';

type Props = {
  /** Kept as it was when the sheet opened, so a section that is deleted meanwhile can still be read. */
  part: Part;
  letter: string;
  /** Opens on this person. */
  person?: string;
  /** Only these people, such as the ones of a team. */
  among?: string[];
  onClose: () => void;
};
const dateOf = (day: string) => `${weekday(day)} ${dayMonth(day)}`;

/** How a section went: everyone who has it with their result, and behind each one what they did. */
export function ResultSheet({ part, letter, person, among, onClose }: Props) {
  const me = useMember();
  const { workspaceId: ws } = me;
  const members = usePeople(ws).data?.members ?? [];
  const title = `${letter} ${titleOf(part)}`;
  const nameOf = (m: Person) => (m.user_id === me.userId ? 'You' : m.name);
  return (
    <PagedSheet title={title} start={person} onClose={onClose}
      pages={Object.fromEntries(members.map((m) => [m.user_id, { title, content: <OneResult part={part} person={m} name={nameOf(m)} /> }]))}>
      <Everyone part={part} among={among} nameOf={nameOf} />
    </PagedSheet>
  );
}

/** What people did in one section, for the list and for one person. */
const useDid = (part: Part) => {
  const me = useMember();
  return useWent(me.userId, me.workspaceId, { user: null, from: part.day, to: part.day });
};

function Everyone({ part, among, nameOf }: { part: Part; among: string[] | undefined; nameOf: (m: Person) => string }) {
  const me = useMember();
  const { workspaceId: ws, settings: { unit } } = me;
  const pages = usePages();
  const people = usePeople(ws);
  const teams = useTeams(ws);
  const own = useOwnDays(ws, part.day, part.day);
  const went = useDid(part);
  const queries = [people, teams, own];
  if (went.isError || queries.some((q) => q.isError && !q.data)) return <Failed retry={() => { went.refetch(); queries.forEach((q) => void q.refetch()); }} />;
  const { rows } = went;
  if (!rows || queries.some((q) => q.isPending)) return <Loading />;

  const { members } = people.data!;
  const ids = countedIn(part, members, rows, among);
  const count = countOf(part, ids, rows, { teams: teams.data, ownDays: own.data });
  const versionBy = (id: string) => didVersion(part, { log: rows.logs.find((l) => l.part_id === part.id && l.user_id === id), sets: rows.sets.filter((s) => s.user_id === id) });
  const byId = new Map(members.map((m) => [m.user_id, m]));
  // Someone with their own version of the day doesn't have this section.
  const others = part.user_id ? [] : ids.filter((id) => own.data!.has(ownDay(id, part.day)) && (!part.team_id || teams.data!.some((t) => [part.team_id, ...(part.also_teams ?? [])].includes(t.id) && t.people.includes(id)))).map((id) => nameOf(byId.get(id)!));
  return (
    <>
      <p className="muted detail">{dateOf(part.day)}{count.of > 0 && `. ${countText(count)} finished`}</p>
      <div className="rows went-people">
        {count.people.map(({ id, did }) => (
          <button key={id} type="button" className="row" data-page={id} onClick={() => pages.open(id)}>
            <Face name={byId.get(id)!.name} />
            <span><b>{nameOf(byId.get(id)!)}</b>{versionBy(id) && <small className="muted detail">{versionBy(id)}</small>}</span>
            <Went did={did === 'open' ? 'missed' : did} text={resultOf(part, id, rows, went.exercises, unit) || DID_WORDS[did]} />
          </button>
        ))}
      </div>
      {!count.of && <p className="muted">Nobody has this section.</p>}
      {others.length > 0 && <p className="muted detail">{others.join(', ')} {others.length > 1 || others[0] === 'You' ? 'have' : 'has'} a different plan that day.</p>}
    </>
  );
}

function OneResult({ part: written, person, name }: { part: Part; person: Person; name: string }) {
  const me = useMember();
  const { workspaceId: ws, settings: { unit } } = me;
  const id = person.user_id;
  const part = useTold(me.userId, ws, id, [written], unit).tell(written);
  const went = useDid(part);
  const feedback = useRows('feedback', me.userId, ws, { user: id, from: part.day, to: part.day });
  const bests = useRows('best_lifts', me.userId, ws, { user: null });
  const body = useBody(ws, id).data;
  const about = { best: bestOf(bests.data, id), unit, body };
  const said = feedback.data?.[0];
  const failed = went.isError || (bests.isError && !bests.data);
  const { rows, exercises } = went;
  const ready = rows !== undefined && !bests.isPending;

  function result({ logs, sets }: NonNullable<typeof rows>) {
    const log = logs.find((l) => l.part_id === part.id && l.user_id === id);
    const own = sets.filter((s) => s.part_id === part.id && s.user_id === id);
    const did: Did = log ? 'done' : own.length ? 'started' : part.day < today() ? 'missed' : 'open';
    const text = resultOf(part, id, { logs, sets }, exercises, unit);
    const more = log ? moreText(log, unit) : [];
    const version = didVersion(part, { log, sets: own });
    const theirs = asDone(part, id, { logs, sets }, exercises);
    return (
      <>
        <Went did={did} text={text || DID_WORDS[did]} />
        {log && wasStopped(log) && <p className="muted detail">Stopped by the time limit.</p>}
        {more.length > 0 && <ul className="went-more">{more.map((m) => <li key={m}>{m}</li>)}</ul>}
        {version && <p className="muted detail">Version: {version}</p>}
        <FormatLine part={theirs} />
        {theirs.items.map((i) => (own.some((s) => s.item_id === i.id) || i.test || isLogged(i, exercises.get(i.exercise_id)) ? (
          <table key={i.id} className="went-sets">
            <caption>{i.name}</caption>
            <thead><tr><th scope="col">Set</th><th scope="col">Planned</th><th scope="col">Lifted</th></tr></thead>
            <tbody>
              {setRows(i, own, about).map((s) => <tr key={s.no}><th scope="row">{s.no}</th><td>{s.planned || <span className="muted">Not planned</span>}</td><td>{s.lifted ? <b>{s.lifted}</b> : <span className="muted">{did === 'done' || did === 'missed' || part.day < today() ? DID_WORDS.missed : DID_WORDS.open}</span>}</td></tr>)}
            </tbody>
          </table>
        ) : <p key={i.id} className="line"><b>{i.name}</b><span>{prescription(i, about.best.get(i.exercise_id), unit, body)}</span></p>))}
      </>
    );
  }
  return (
    <div className="went-one">
      <p className="muted detail">{name}, {dateOf(part.day)}</p>
      {failed ? <Failed retry={() => { went.refetch(); void bests.refetch(); }} /> : ready ? result(rows) : <Loading />}
      {said && <Said said={said} />}
      {person.role === 'client' && <Comments me={me.userId} ws={ws} clientId={id} partId={part.id} />}
    </div>
  );
}
