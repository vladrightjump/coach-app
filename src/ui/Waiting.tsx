import { Loading } from './State.tsx';

type Read = { isPending: boolean; fetchStatus: 'fetching' | 'paused' | 'idle' };
/** What stands where something is still being read. Without a connection it says so, because it only comes when there is one again. */
export function Waiting({ of }: { of: Read[] }) {
  if (!of.some((q) => q.isPending && q.fetchStatus === 'paused')) return <Loading />;
  return (
    <div className="empty" role="status">
      <h3>No connection</h3>
      <p className="muted">This shows up as soon as you're online again.</p>
    </div>
  );
}
