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
        <section className="note">
          <p>{me.role === 'coach' ? 'Coach' : 'Client'} in {me.workspace}</p>
          <p className="muted" style={{ overflowWrap: 'anywhere' }}>{session?.user.email}</p>
          <button type="button" className="btn quiet" onClick={() => void leave()}>Sign out</button>
        </section>
      </div>
    </>
  );
}
