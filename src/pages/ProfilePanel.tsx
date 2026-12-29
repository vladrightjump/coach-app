import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { usePeople } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { goalLine, trainsOn } from '../lib/profile.ts';
import { useCoachNote, useIntake, useTitledNotes, type TitledNote } from '../lib/social.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import './profile.css';

type Props = { /** The coach who looks. */ me: string; ws: string; person: string };

/** What someone told about themselves, for the coach who writes for them. */
export function ProfilePanel({ me, ws, person }: Props) {
  const people = usePeople(ws);
  const answers = useIntake(ws, person);
  if ((answers.isError && answers.data === undefined) || (people.isError && !people.data)) return <Failed retry={() => { void answers.refetch(); void people.refetch(); }} />;
  if (answers.isPending || people.isPending) return <Loading />;
  const who = people.data.members.find((p) => p.user_id === person);
  const said = answers.data;
  const facts: [string, string][] = said ? [['Goal', goalLine(said)], ['Trains on', trainsOn(said.slots)], ['What hurts', said.hurts], ...said.equipment.map((g): [string, string] => [g.place, g.things])] : [];
  const known = facts.filter(([, v]) => v);
  if (!known.length) {
    if (who?.role !== 'client') return <p className="muted">{person === me ? 'Your clients answer questions about their goal, days and equipment. You have none to answer.' : 'Only clients answer questions about themselves.'}</p>;
    return (
      <div className="stack no-answers">
        <p>{who.name} didn't answer yet</p>
        <Link to="/inbox" search={{ who: person }} className="btn quiet">Write to {who.name}</Link>
      </div>
    );
  }
  return (
    <dl className="profile">
      {known.map(([k, v]) => <div key={k}><dt className="muted detail">{k}</dt><dd className={k === 'What hurts' && v !== 'Nothing' ? 'sore engine' : undefined}>{v}</dd></div>)}
    </dl>
  );
}

/** What coaches write down for themselves. Clients never see it. */
export function NotesPanel(props: Props) {
  return <Notes key={props.person} {...props} />;
}

function Notes({ ws, person }: Props) {
  const toast = useToast();
  const first = useCoachNote(ws, person);
  const titled = useTitledNotes(ws, person);
  /** Added here and not saved yet. The id stays, so the box does too. */
  const [added, setAdded] = useState<string[]>([]);
  if ((first.isError && first.data === undefined) || (titled.isError && !titled.data)) return <Failed retry={() => { void first.refetch(); void titled.refetch(); }} />;
  if (first.data === undefined || !titled.data) return <Loading />;
  const saved = titled.data;
  const all: TitledNote[] = [...saved, ...added.filter((id) => !saved.some((n) => n.id === id)).map((id) => ({ id, title: '', note: '' }))];

  function remove(note: TitledNote, onKept: () => void) {
    const drop = () => setAdded((old) => old.filter((id) => id !== note.id));
    if (!saved.some((n) => n.id === note.id)) return drop();
    titled.remove.mutateAsync(note.id).then(() => {
      drop();
      toast({ text: 'The note is deleted', undo: () => void titled.save.mutateAsync(note).catch((e: unknown) => toast({ text: `The note isn't back. ${explain(e)}` })) });
    }, (e: unknown) => { onKept(); toast({ text: `The note isn't deleted. ${explain(e)}` }); });
  }
  return (
    <div className="coach-notes">
      <p className="muted detail">Only coaches see these. They save when you leave the box.</p>
      <FirstNote note={first.data} save={first.save.mutateAsync} />
      {all.map((n) => <TitledBox key={n.id} note={n} fresh={added.includes(n.id)} save={titled.save.mutateAsync} onRemove={remove} />)}
      <button type="button" className="see add-note" onClick={() => setAdded((old) => [...old, crypto.randomUUID()])}><Icon name="plus" size={20} />Add a note</button>
    </div>
  );
}

/** Text that is saved when its box is left, also by closing the page. */
function useDraft<T>(saved: T, same: (a: T, b: T) => boolean, send: (value: T) => Promise<unknown>) {
  const toast = useToast();
  const [typed, setTyped] = useState<T | null>(null);
  const [problem, setProblem] = useState('');
  const sent = useRef<T | null>(null);
  const here = useRef(true);
  /** While the note is being deleted, so it isn't saved again on the way out. */
  const held = useRef(false);
  const latest = useRef(() => {});
  const leave = () => {
    if (held.current || typed === null || same(typed, sent.current ?? saved)) return;
    sent.current = typed;
    setProblem('');
    send(typed).then(() => toast({ text: 'Your note is saved' }), (e: unknown) => {
      sent.current = null; // So leaving the box again tries again.
      const text = `Your note isn't saved. ${explain(e)}`;
      if (here.current) setProblem(text);
      else toast({ text });
    });
  };
  // Going back closes the page without leaving the box first.
  useEffect(() => { latest.current = leave; });
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; latest.current(); };
  }, []);
  return { value: typed ?? saved, change: setTyped, leave, hold: (on: boolean) => { held.current = on; }, problem };
}

const Problem = ({ text, retry }: { text: string; retry: () => void }) => (text ? <p className="alert detail" role="alert">{text} <button type="button" className="see small" onClick={retry}>Try again</button></p> : null);

function FirstNote({ note, save }: { note: string; save: (note: string) => Promise<unknown> }) {
  const draft = useDraft(note, (a, b) => a === b, save);
  return (
    <div className="note-box">
      <label><b>Your notes</b><textarea value={draft.value} maxLength={4000} rows={2} onChange={(e) => draft.change(e.target.value)} onBlur={draft.leave} /></label>
      <Problem text={draft.problem} retry={draft.leave} />
    </div>
  );
}

function TitledBox({ note, fresh, save, onRemove }: { note: TitledNote; fresh: boolean; save: (note: TitledNote) => Promise<unknown>; onRemove: (note: TitledNote, onKept: () => void) => void }) {
  const draft = useDraft(note, (a, b) => a.title.trim() === b.title.trim() && a.note === b.note, (n) => save({ ...n, title: n.title.trim() }));
  const { value } = draft;
  const title = useRef<HTMLInputElement>(null);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a box that was just added
  useEffect(() => { if (fresh) title.current?.focus(); }, []);
  const name = value.title.trim() || 'without a title';
  return (
    <div className="note-box" role="group" aria-label={`Note ${name}`} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) draft.leave(); }}>
      <div className="note-top">
        <input ref={title} aria-label="Title" placeholder="Title" value={value.title} maxLength={80} onChange={(e) => draft.change({ ...value, title: e.target.value })} />
        <button type="button" className="ic" aria-label={`Delete the note ${name}`} onClick={() => { draft.hold(true); onRemove({ ...value, title: value.title.trim() }, () => draft.hold(false)); }}><Icon name="trash" size={20} /></button>
      </div>
      <textarea aria-label={`Text of the note ${name}`} placeholder="Write something" value={value.note} maxLength={4000} rows={2} onChange={(e) => draft.change({ ...value, note: e.target.value })} />
      <Problem text={draft.problem} retry={draft.leave} />
    </div>
  );
}
