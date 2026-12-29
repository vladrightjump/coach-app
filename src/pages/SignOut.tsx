import { useState } from 'react';
import { hasUnsent, leave } from '../lib/leave.ts';
import { useSession } from '../lib/session.ts';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';

type Props = { words?: string; className?: string; onLeft?: () => void };
/** Asks first when something would be lost. */
export function SignOut({ words = 'Sign out', className = 'btn quiet wide', onLeft }: Props) {
  const user = useSession()?.user.id;
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  async function go(sure: boolean) {
    if (!user || busy) return;
    setBusy(true);
    if (!sure && (await hasUnsent(user))) setAsked(true);
    else {
      await leave(user);
      onLeft?.();
    }
    setBusy(false);
  }
  return (
    <>
      <button type="button" className={className} aria-disabled={busy} onClick={() => void go(false)}>{words}</button>
      {asked && <Sheet label="Not everything is sent yet" onClose={() => setAsked(false)}><Ask busy={busy} onYes={() => void go(true)} /></Sheet>}
    </>
  );
}
function Ask({ busy, onYes }: { busy: boolean; onYes: () => void }) {
  const close = useClose();
  return (
    <>
      <SheetHead title="Not everything is sent yet" />
      <div className="stack">
        <p>Some of your results, messages or videos are only on this device. If you stay, they go once there is a connection. If you sign out now, they are deleted.</p>
        <button type="button" className="btn wide tall danger" disabled={busy} onClick={onYes}>{busy ? 'Signing out' : 'Sign out and delete it'}</button>
        <button type="button" className="btn quiet wide" onClick={close}>Stay</button>
      </div>
    </>
  );
}
