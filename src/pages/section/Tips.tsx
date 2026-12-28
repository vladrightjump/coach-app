import { NoteBox } from '../../ui/NoteBox.tsx';
import { PageDone } from '../../ui/PagedSheet.tsx';
import type { PartDraft } from '../../lib/workout.ts';
import type { Change } from './Settings.tsx';

/** How to do it well, apart from what to do. */
export function TipsPage({ value, onChange }: { value: PartDraft; onChange: Change }) {
  return (
    <div className="stack">
      <NoteBox label="Tips for them" value={value.tips ?? ''} onChange={(tips) => onChange((old) => ({ ...old, tips }))} placeholder="Keep the first round easy" />
      <p className="muted detail">They see tips apart from the workout, before they start.</p>
      <PageDone />
    </div>
  );
}
