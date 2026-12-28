import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useLeave } from '../lib/leave.ts';
import { useSession } from '../lib/session.ts';
import { InstallCard } from '../ui/InstallCard.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { ChangePassword } from './ChangePassword.tsx';
import { useMember } from './Shell.tsx';

export function You() {
  const me = useMember();
  const session = useSession();
  const leave = useLeave();
  const [changing, setChanging] = useState(false);
  const email = session?.user.email;
  return (
    <>
      <div className="head"><h1>{me.name}</h1></div>
      <div className="notes">
        <InstallCard />
        {me.role === 'coach' && (
          <section className="card easy note">
            <h2>Your own training</h2>
            <p>See and log what's planned for everyone and for you.</p>
            <Link to="/today" className="btn">Open today</Link>
          </section>
        )}
        <section className="note">
          <p>{me.role === 'coach' ? 'Coach' : 'Client'} in {me.workspace}</p>
          <p className="muted" style={{ overflowWrap: 'anywhere' }}>{email}</p>
          {email && <button type="button" className="btn quiet" onClick={() => setChanging(true)}>Change password</button>}
          <button type="button" className="btn quiet" onClick={() => void leave()}>Sign out</button>
        </section>
      </div>
      {changing && email && <Sheet label="Change your password" onClose={() => setChanging(false)}><ChangePassword email={email} /></Sheet>}
    </>
  );
}
