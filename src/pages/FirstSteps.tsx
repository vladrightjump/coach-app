import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { today } from '../lib/days.ts';
import { useFirstSteps } from '../lib/firstSteps.ts';
import { Icon } from '../ui/Icon.tsx';
import { NewInvite } from './clients/Invites.tsx';
import './first-steps.css';
import { useMember } from './Shell.tsx';

/** What a new coach does first. It goes away when all of it is done. */
export function FirstSteps({ day = today() }: { /** The day to write. */ day?: string }) {
  const { workspaceId } = useMember();
  const [inviting, setInviting] = useState(false);
  const steps = useFirstSteps(workspaceId);
  if (!steps || (steps.done && !inviting)) return null;
  const { written, invited, joined } = steps;
  return (
    <section className="first-steps plain-card" aria-labelledby="first-steps">
      <h2 id="first-steps" className="sub">Three first steps</h2>
      <ul>
        <Step done={written} name="Write a day" about="For all clients, a team or one person"><Link to="/day" search={{ day }} className="btn">Write a day</Link></Step>
        <Step done={invited} name="Invite someone" about="You get a link to send them"><button type="button" className={written ? 'btn' : 'btn quiet'} onClick={() => setInviting(true)}>Invite someone</button></Step>
        <Step done={joined} name="They join" about="They open the link and see their plan" />
      </ul>
      {inviting && <NewInvite onClose={() => setInviting(false)} />}
    </section>
  );
}

function Step({ done, name, about, children }: { done: boolean; name: string; about: string; children?: ReactNode }) {
  return (
    <li data-done={done}>
      <span className="step-mark" aria-hidden="true">{done && <Icon name="check" size={16} />}</span>
      <span><b>{name}</b>{done && <span className="hide">, done</span>}<span className="muted detail">{about}</span></span>
      {!done && children}
    </li>
  );
}
