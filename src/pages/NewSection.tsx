import { useState } from 'react';
import { today } from '../lib/days.ts';
import { withFormat } from '../lib/format.ts';
import { canRank, usualScore } from '../lib/scores.ts';
import { loosen } from '../lib/spread.ts';
import { KINDS, type SectionKind } from '../lib/types.ts';
import { MAIN } from '../lib/versions.ts';
import { finished, isEmpty, titleOf, type PartDraft } from '../lib/workout.ts';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { SaveBenchmark } from './Benchmarks.tsx';
import { Section } from './Section.tsx';
import { MINUTES, SectionSheet } from './section/Settings.tsx';
import { useMember } from './Shell.tsx';
import { SaveTemplate } from './TemplatesSheet.tsx';

type Props = { what: 'template' | 'benchmark'; /** Gets the id of what was saved. */ onSaved: (id: string) => void; onClose: () => void };
/** Writes one section straight into the library, without a day. */
export function NewSection({ what, onSaved, onClose }: Props) {
  const { settings } = useMember();
  const start = (kind: SectionKind): PartDraft => ({ user_id: null, team_id: null, day: today(), position: 1, kind, name: '', note: '', minutes: MINUTES[kind], score: usualScore({ user_id: null, kind }, settings, null), format: null, items: [], own_day: false });
  // A benchmark needs a result to compare, so it starts as a workout for time.
  const [draft, setDraft] = useState<PartDraft | null>(() => (what === 'benchmark' ? withFormat(start('engine'), { type: 'for_time', rounds: null, cap: null }) : null));
  const [version, setVersion] = useState(MAIN);
  const [open, setOpen] = useState<'settings' | 'save' | null>(null);
  const title = `New ${what}`;
  const unranked = what === 'benchmark' && draft !== null && !canRank(draft.score);
  const part = draft && finished(draft);
  const shut = () => setOpen(null);
  return (
    <Sheet label={title} className="full" guard onClose={onClose}>
      <SheetHead title={title} />
      {!draft || !part ? (
        <div className="stack">
          <p className="muted">What kind of section is it?</p>
          <div className="wrap adds" role="group" aria-label="Kind">{KINDS.map((k) => <button key={k.id} type="button" className={`chip ${k.id}`} onClick={() => setDraft(start(k.id))}>{k.name}</button>)}</div>
          <p className="muted detail">To save a whole day or a week, open it in the plan and choose Save as a template.</p>
        </div>
      ) : (
        <div className="stack new-section">
          <div className="sections">
            <section className={`card ${draft.kind}`} aria-label={titleOf(draft)}>
              <Section letter="" value={draft} version={version} onVersion={setVersion} team={null} fresh onChange={(by) => setDraft((old) => old && by(old))} onMore={() => setOpen('settings')} handle={null} />
            </section>
          </div>
          {unranked && <p className="detail" role="status">Results of this can't be compared. Pick another score in the settings of the section.</p>}
          <button type="button" className="btn wide tall" disabled={isEmpty(draft) || unranked} onClick={() => setOpen('save')}>Save as a {what}</button>
        </div>
      )}
      {draft && open === 'settings' && <SectionSheet value={draft} fresh days={[]} version={version} onVersion={setVersion} onChange={(by) => setDraft((old) => old && by(old))} onClose={shut} />}
      {part && open === 'save' && (what === 'template'
        ? <SaveTemplate kind="section" parts={loosen([part], part.day)} name={titleOf(part)} onSaved={onSaved} onClose={shut} />
        : <SaveBenchmark part={part} from={null} onSaved={onSaved} onClose={shut} />)}
    </Sheet>
  );
}
