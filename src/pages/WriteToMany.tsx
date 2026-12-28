import { useState } from 'react';
import type { Person } from '../lib/data.ts';
import { useSendToMany } from '../lib/social.ts';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';
import { peopleText } from './TeamTalk.tsx';

type Props = { people: Person[]; onSent: () => void; onClose: () => void };

/** One message to several people, as a talk with each of them. */
export function WriteToMany(props: Props) {
  // Someone can leave the group while it is open. The sheet stays, and so do the words.
  return <Sheet label={`Write to ${nameOf(props.people)}`} onClose={props.onClose} guard><Content {...props} /></Sheet>;
}
const nameOf = (people: Person[]) => (people.length === 1 ? people[0]!.name : peopleText(people.length));

function Content({ people, onSent }: Props) {
  const send = useSendToMany(useMember());
  const [text, setText] = useState('');
  const toast = useToast();
  const close = useClose();
  const to = nameOf(people);
  return (
    <>
      <SheetHead title={`Write to ${to}`} />
      <form onSubmit={(e) => {
        e.preventDefault();
        send(people.map((p) => p.user_id), text);
        toast({ text: `Sent to ${to}` });
        onSent();
        close();
      }}>
        {people.length > 1 && <p className="many">{people.map((p) => p.name).join(', ')}</p>}
        <label className="field">Message<textarea className="in" value={text} onChange={(e) => setText(e.target.value)} required maxLength={2000} /></label>
        {people.length > 1 && <p className="muted detail">Each of them gets it in their own talk with you. Nobody sees who else got it.</p>}
        <button className="btn wide tall pinned" disabled={!text.trim() || !people.length}>Send to {to}</button>
      </form>
    </>
  );
}
