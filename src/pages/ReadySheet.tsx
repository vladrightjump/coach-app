import type { Ready } from '../lib/ready.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';

/** Known workouts, added as a section the coach can still change. */
export function ReadySheet({ title, groups, onPick, onClose }: { title: string; groups: { name: string; all: Ready[] }[]; onPick: (ready: Ready) => void; onClose: () => void }) {
  return (
    <Sheet label={title} className="full" onClose={onClose}>
      <SheetHead title={title} />
      <div className="ready">
        {groups.map((g) => (
          <section key={g.name} aria-label={g.name}>
            {groups.length > 1 && <h3>{g.name}</h3>}
            {g.all.map((r) => <button key={r.name} type="button" onClick={() => onPick(r)}><span><b>{r.name}</b><span className="muted detail">{r.about}</span></span><Icon name="plus" size={20} /></button>)}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
