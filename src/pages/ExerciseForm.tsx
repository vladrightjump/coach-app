import { useId, type FormEvent } from 'react';
import { useInstructions, useSaveExercise } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { KINDS, MEASURES, type Exercise, type ExerciseDraft, type Kind, type Measure } from '../lib/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';

type Props = { ws: string; exercise: Exercise | null; name: string; onClose: () => void; onSaved: (id: string) => void };
const listOf = (value: FormDataEntryValue | null) => [...new Set(String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean))];

export function ExerciseForm(props: Props) {
  const title = props.exercise ? 'Edit exercise' : 'New exercise';
  return (
    <Sheet label={title} onClose={props.onClose} guard>
      <SheetHead title={title} />
      {props.exercise ? <WithInstructions {...props} exercise={props.exercise} /> : <Fields {...props} instructions="" />}
    </Sheet>
  );
}

/** Waits for the notes, so that saving can't replace them with an empty field. */
function WithInstructions(props: Props & { exercise: Exercise }) {
  const q = useInstructions(props.exercise.id);
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed retry={() => void q.refetch()} />;
  return <Fields {...props} instructions={q.data} />;
}

function Fields({ ws, exercise, name, instructions, onSaved }: Props & { instructions: string }) {
  const save = useSaveExercise(ws);
  const errorId = useId();
  const close = useClose();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const draft: ExerciseDraft = {
      name: String(f.get('name')).trim(),
      synonyms: listOf(f.get('synonyms')).slice(0, 12),
      kind: f.get('kind') as Kind,
      measure: f.get('measure') as Measure,
      equipment: String(f.get('equipment')).trim().toLowerCase(),
      muscles: listOf(f.get('muscles')).map((m) => m.toLowerCase()),
      instructions: String(f.get('instructions')).trim(),
    };
    save.mutate({ id: exercise?.id ?? null, draft }, { onSuccess: (id) => { onSaved(id); close(); } });
  }
  return (
    <form onSubmit={submit} aria-describedby={errorId}>
      <label className="field">Name<input className="in" name="name" defaultValue={name} required maxLength={120} pattern=".*\S.*" autoComplete="off" /></label>
      <label className="field">Also found as<input className="in" name="synonyms" autoCapitalize="none" defaultValue={exercise?.synonyms.join(', ')} autoComplete="off" /><small>Short names or other languages, with commas between them</small></label>
      <fieldset className="kinds">
        <legend>Kind</legend>
        {KINDS.map((k) => (
          <label key={k.id} className={k.id}><input type="radio" name="kind" value={k.id} defaultChecked={k.id === (exercise?.kind ?? 'strength')} />{k.name}<Icon name="check" size={18} /></label>
        ))}
      </fieldset>
      <label className="field">Clients log<select className="in" name="measure" defaultValue={exercise?.measure ?? 'weight_reps'}>{MEASURES.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <div className="pair">
        <label className="field">Equipment<input className="in" name="equipment" autoCapitalize="none" defaultValue={exercise?.equipment} maxLength={60} autoComplete="off" /></label>
        <label className="field">Muscles<input className="in" name="muscles" autoCapitalize="none" defaultValue={exercise?.muscles.join(', ')} autoComplete="off" /></label>
      </div>
      <label className="field">How to do it<textarea className="in" name="instructions" defaultValue={instructions} maxLength={8000} /></label>
      <p id={errorId} className="alert detail" role="alert">{save.isError ? (Object(save.error).code === '23505' ? 'You already have an exercise with this name.' : explain(save.error)) : ''}</p>
      <button className="btn wide tall pinned" disabled={save.isPending}>{save.isPending ? 'Saving' : 'Save exercise'}</button>
    </form>
  );
}
