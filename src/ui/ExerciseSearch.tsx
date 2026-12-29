import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSaveExercise } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { buildIndex, readLine, search, type Index } from '../lib/search.ts';
import type { Exercise, Kind, Measure } from '../lib/types.ts';
import type { Unit } from '../lib/units.ts';
import { itemFrom, prescription, type Item, type Line } from '../lib/workout.ts';
import { thumbnail } from '../lib/youtube.ts';
import { Icon } from './Icon.tsx';

const MEASURE: Record<Kind, Measure> = { warm_up: 'reps', strength: 'weight_reps', engine: 'distance_time', easy: 'reps', cooldown: 'time' };

type Props = {
  library: Exercise[];
  label: string;
  hint?: string;
  /** What to type, inside the empty field. */
  example?: string;
  onPick: (exercise: Pick<Exercise, 'id' | 'name' | 'measure'>, line: Line) => void;
  unit?: Unit;
  /** Lets a coach add an exercise that isn't in the library yet. */
  create?: { ws: string; kind: Kind };
  /** Shows the label inside the empty field instead of above it. */
  compact?: boolean;
  autoFocus?: boolean;
  /** What picking one makes, to say it next to its name. */
  make?: (exercise: Exercise, line: Line) => Item;
  /** Exercises this coach works with. They go first when others match as well. */
  used?: Set<string>;
  /** Lists exercises of the same kind before anything is typed. */
  browse?: boolean;
};

const indexes = new WeakMap<Exercise[], Index<Exercise>>();
/** Built once for a library, because a day has a search in every section. */
function indexOf(library: Exercise[]) {
  const index = indexes.get(library) ?? buildIndex(library);
  indexes.set(library, index);
  return index;
}

/** Suggests exercises while someone types, and reads sets, reps and load from the same line. */
export function ExerciseSearch({ library, label, hint, example = 'Back squat 5x5 80%', onPick, unit = 'kg', create, make = itemFrom, compact = false, autoFocus = false, used, browse = false }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const [here, setHere] = useState(false);
  const index = indexOf(library);
  const save = useSaveExercise(create?.ws ?? '');
  const line = useMemo(() => readLine(index, text), [index, text]);
  const loaded = line.pct !== null || line.kg !== null || Boolean(line.plan);
  const kind = create?.kind;
  const found = useMemo(() => (line.query ? search(index, line.query, (e) => (used?.has(e.id) ? 2 : 0) + (loaded && e.measure === 'weight_reps' ? 1 : 0)).slice(0, browse ? 20 : 6) : browse ? library.filter((e) => e.kind === kind || (kind === 'cooldown' && e.kind === 'warm_up' && e.measure === 'time')).toSorted((a, b) => Number(b.hasVideo) - Number(a.hasVideo)).slice(0, 20) : []), [index, line.query, library, browse, kind, used, loaded]);
  const known = found.some((e) => e.name.toLowerCase() === line.query.toLowerCase());
  const canCreate = Boolean(create && /\p{L}{2}/u.test(line.query) && !known);
  const count = found.length + (canCreate ? 1 : 0);
  const list = useRef<HTMLUListElement>(null);
  // Under a field at the bottom of the page they would open below the screen. A sheet to browse is long and has its field on top.
  useEffect(() => { if (line.query && count && !browse) list.current?.scrollIntoView({ block: 'nearest' }); }, [line.query, count, browse]);
  useEffect(() => { if (at) list.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);

  function pick(exercise: Pick<Exercise, 'id' | 'name' | 'measure'>) {
    onPick(exercise, line);
    setText('');
    setAt(0);
  }
  function choose(i: number) {
    const exercise = found[i];
    if (exercise) return pick(exercise);
    if (!create || !canCreate || save.isPending) return;
    const name = line.query.charAt(0).toUpperCase() + line.query.slice(1);
    const measure = loaded ? 'weight_reps' : MEASURE[create.kind];
    save.mutate({ id: null, draft: { name, kind: create.kind, measure, synonyms: [], equipment: '', muscles: [], instructions: '' } }, { onSuccess: (newId) => pick({ id: newId, name, measure }) });
  }
  function keys(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault(); // Enter picks a suggestion here. It doesn't save the form.
      if (count && line.query) choose(at);
    } else if (e.key === 'Escape' && text) {
      e.preventDefault();
      e.stopPropagation();
      setText('');
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && count) {
      e.preventDefault();
      setAt((at + (e.key === 'ArrowDown' ? 1 : count - 1)) % count);
    }
  }
  return (
    <div className="picker">
      <label className={compact ? 'hide' : 'field'} htmlFor={id}>{label}</label>
      <input id={id} ref={(el) => { if (autoFocus) el?.setAttribute('autofocus', ''); /* A dialog looks for this when it opens. */ }} className="in" type="text" role="combobox" aria-expanded={count > 0} aria-controls={`${id}-list`} aria-activedescendant={count ? `${id}-${at}` : undefined} aria-autocomplete="list"
        value={text} placeholder={compact && !here ? `${label}, such as back squat 5@70% 3@80%` : example} autoFocus={autoFocus} onFocus={() => setHere(true)} onBlur={() => setHere(false)} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" maxLength={160}
        onChange={(e) => { setText(e.target.value); setAt(0); save.reset(); }} onKeyDown={keys} />
      {hint && !count && <small className="muted">{hint}</small>}
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Suggestions" hidden={!count}>
        {found.map((e, i) => {
          const video = e.videos.find((v) => !v.unavailable);
          return (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the field handles the keys
            <li key={e.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(ev) => ev.preventDefault()} onClick={() => choose(i)}>
              <span className={`pic ${e.kind}`} aria-hidden="true">{video && <img src={thumbnail(video.youtube_id)} alt="" />}</span>
              <b>{e.name}</b>
              <span className="muted detail">{(create || line.sets || line.reps || line.pct || line.kg) && prescription(make(e, line), undefined, unit)}</span>
            </li>
          );
        })}
        {canCreate && (
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the field handles the keys
          <li id={`${id}-${found.length}`} role="option" aria-selected={at === found.length} onPointerDown={(ev) => ev.preventDefault()} onClick={() => choose(found.length)}>
            <span className="pic" aria-hidden="true"><Icon name="plus" size={20} /></span>
            <b>Create “{line.query}”</b>
          </li>
        )}
      </ul>
      {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
    </div>
  );
}
