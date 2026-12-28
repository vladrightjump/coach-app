import { Link } from '@tanstack/react-router';
import { useLeave } from '../lib/leave.ts';
import { useSession } from '../lib/session.ts';
import { InstallCard } from '../ui/InstallCard.tsx';
import { useMember } from './Shell.tsx';

export function You() {
  const me = useMember();
  const session = useSession();
  const leave = useLeave();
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
          <p className="muted" style={{ overflowWrap: 'anywhere' }}>{session?.user.email}</p>
          <button type="button" className="btn quiet" onClick={() => void leave()}>Sign out</button>
        </section>
      </div>
    </>
  );
}
