import { useState } from 'react';
import { explain } from '../lib/errors.ts';
import { ALL, SCORE_NAMES, type Kind } from '../lib/scores.ts';
import { useSettings } from '../lib/social.ts';
import type { Me } from '../lib/types.ts';
import { SettingRow } from '../ui/SettingRow.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Kinds } from './section/Score.tsx';

/** Without a usual one, only a workout for time or an AMRAP asks for something. A time isn't here, because it makes every new section run for time. */
type Usual = 'none' | Exclude<Kind, 'time'>;
const NAMES: Record<Usual, string> = { ...SCORE_NAMES, none: 'Time or rounds' };
const FIRST: Usual[] = ['none', 'weight', 'reps', 'calories', 'meters'];
const REST = (ALL as Usual[]).filter((k) => !FIRST.includes(k) && (k as Kind) !== 'time');
const nameOf = (score: Me['settings']['usual_team']) => (score ? SCORE_NAMES[score] : NAMES.none);

/** The lines that open it, for the plans of teams and of one person. */
export function UsualScores({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SettingRow name="Usual score for teams" value={nameOf(me.settings.usual_team)} onOpen={() => setOpen(true)} />
      <SettingRow name="Usual score for one person" value={nameOf(me.settings.usual_person)} onOpen={() => setOpen(true)} />
      {open && <UsualScore me={me} onClose={() => setOpen(false)} />}
    </>
  );
}

/** What new sections ask for when how they run doesn't say it. */
export function UsualScore({ me, onClose }: { me: Me; onClose: () => void }) {
  const settings = useSettings(me);
  const toast = useToast();
  const kinds = (label: string, key: 'usual_team' | 'usual_person') => (
    <Kinds label={label} first={FIRST} rest={REST} names={NAMES} isOn={(k) => k === (me.settings[key] ?? 'none')} onPick={(k) => settings.mutate({ [key]: k === 'none' ? null : k }, { onError: (e) => toast({ text: explain(e) }) })} />
  );
  return (
    <Sheet label="Usual score" onClose={onClose}>
      <SheetHead title="Usual score" />
      <div className="stack">
        <p className="muted detail">What a new section asks for. For time always asks for a time, and an AMRAP for rounds and reps.</p>
        {kinds('For teams and all clients', 'usual_team')}
        {kinds('For one person', 'usual_person')}
        <p className="muted detail">Sections you already wrote stay as they are.</p>
        <Done />
      </div>
    </Sheet>
  );
}
const Done = () => <button type="button" className="btn wide" onClick={useClose()}>Done</button>;
