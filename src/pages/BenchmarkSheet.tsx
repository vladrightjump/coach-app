import { dayText } from '../lib/records.ts';
import { headOf, loggedText, sinceText } from '../lib/scores.ts';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import type { Compared } from './Records.tsx';
import { useMember } from './Shell.tsx';

/** Every result of one person in one benchmark. They belong to the workouts, so they change there. */
export function BenchmarkSheet({ line, onClose }: { line: Compared; onClose: () => void }) {
  const { unit } = useMember().settings;
  const { all, now, before, best } = line.mine;
  const change = before && sinceText(line.score, now, before, unit);
  const said = !before ? `One result so far, ${dayText(now.day)}` : change === 'Same as last time' ? `Same as on ${dayText(before.day)}` : `${change} since ${dayText(before.day)}`;
  return (
    <Sheet label={line.title} className={`card record ${line.benchmark ? 'engine' : 'test'}`} onClose={onClose}>
      <SheetHead title={line.title} />
      <div className="record-body benchmark-body">
        <div>
          <p className="kg huge">{loggedText(now, unit)}</p>
          <p className="muted detail">{said}. {headOf(line)}.</p>
        </div>
        <section>
          <h3>All results</h3>
          <ul className="every">
            {all.toReversed().map((r) => <li key={r.part_id}><span><b>{loggedText(r, unit)}</b> <span className="muted detail">{dayText(r.day)}</span></span>{all.length > 1 && r === best && <span className="detail">Best</span>}</li>)}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}
