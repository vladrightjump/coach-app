import { READY, type Ready } from '../lib/ready.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';

/** Known workouts, added as a section the coach can still change. */
export function ReadySheet({ onPick, onClose }: { onPick: (ready: Ready) => void; onClose: () => void }) {
  return (
    <Sheet label="Ready-made workouts" className="full" onClose={onClose}>
      <SheetHead title="Ready-made workouts" />
      <div className="ready">
        {READY.map((g) => (
          <section key={g.name} aria-label={g.name}>
            <h3>{g.name}</h3>
            {g.all.map((r) => <button key={r.name} type="button" onClick={() => onPick(r)}><span><b>{r.name}</b><span className="muted detail">{r.about}</span></span><Icon name="plus" size={20} /></button>)}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
