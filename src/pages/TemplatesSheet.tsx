import { useState, type FormEvent } from 'react';
import { useLibrary } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import type { Loose } from '../lib/spread.ts';
import { aboutOf, ANY, goneFrom, KIND_NAMES, kindOf, MOST_TAGS, narrow, tagsFrom, tagsIn, useTemplateActions, useTemplates, type Narrow, type Template, type TemplateKind } from '../lib/templates.ts';
import { SECTIONS, type Exercise, type SectionKind } from '../lib/types.ts';
import { newId } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { SearchField } from '../ui/SearchField.tsx';
import { Sheet, SheetHead, startsHere, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

type Props = {
  kinds: TemplateKind[];
  onPick: (template: Template) => void;
  /** What can be saved from here, such as the week that is open. */
  keep?: { label: string; onKeep: () => void };
  onClose: () => void;
};
/** The templates over the plan or a day. A tap adds one. */
export function TemplatesSheet({ kinds, onPick, keep, onClose }: Props) {
  const me = useMember();
  const { data, isError, refetch } = useTemplates(me.workspaceId);
  const { data: library } = useLibrary(me.workspaceId);
  const [by, setBy] = useState(ANY);
  const all = (data ?? []).filter((t) => kinds.includes(t.kind));
  return (
    <Sheet label="From your library" className="full" onClose={onClose}>
      <SheetHead title="From your library" />
      {isError && !data ? <Failed retry={() => void refetch()} /> : !data ? <Loading /> : (
        <div className="template-sheet">
          {all.length > 0
            ? <><TemplateFinder by={by} onChange={setBy} /><TemplateList all={all} library={library} kinds={kinds} by={by} onChange={setBy} onPick={onPick} /></>
            : <p className="muted">Nothing saved yet. Write a section, a day or a week once, save it, and add it again here.</p>}
          {keep && <button type="button" className="btn quiet wide" onClick={keep.onKeep}><Icon name="plus" size={20} />{keep.label}</button>}
        </div>
      )}
    </Sheet>
  );
}

/** What the search of the library looks at. */
export const FIND = 'Name, exercise or tag';
type Filter = { by: Narrow; onChange: (by: Narrow) => void };
export const TemplateFinder = ({ by, onChange }: Filter) => (
  <SearchField label="Find a template" hint={FIND} value={by.text} onChange={(text) => onChange({ ...by, text })} />
);

type ListProps = Filter & {
  all: Template[];
  /** Left out while it loads. Then nothing is said about exercises that are gone. */
  library: Exercise[] | undefined;
  kinds?: TemplateKind[];
  /** The one that is open beside the list. Left out where a tap adds the template. */
  openId?: string;
  onPick: (template: Template) => void;
};
const KINDS = Object.keys(KIND_NAMES) as TemplateKind[];
/** The chips and the rows, the same in the library and over a plan. */
export function TemplateList({ all, library, kinds = KINDS, by, onChange, openId, onPick }: ListProps) {
  const found = narrow(all, by);
  const trainings = SECTIONS.filter((s) => all.some((t) => t.kind === 'section' && t.parts[0]!.kind === s.id));
  return (
    <div className="template-list">
      <div className="chips" role="group" aria-label="Show">
        <button type="button" className="chip" aria-pressed={!by.kind && !by.training && !by.tag} onClick={() => onChange({ ...ANY, text: by.text })}>All</button>
        {KINDS.filter((k) => kinds.includes(k)).map((k) => <button key={k} type="button" className="chip" aria-pressed={by.kind === k} onClick={() => onChange({ ...by, kind: by.kind === k ? null : k, training: k === 'section' ? by.training : null })}>{KIND_NAMES[k]}</button>)}
        {trainings.map((s) => <button key={s.id} type="button" className="chip" aria-pressed={by.training === s.id} onClick={() => onChange({ ...by, kind: by.kind === 'section' ? 'section' : null, training: by.training === s.id ? null : s.id })}><i className={s.id} />{s.name}</button>)}
        {tagsIn(all).map((tag) => <button key={`#${tag}`} type="button" className="chip" aria-pressed={by.tag === tag} onClick={() => onChange({ ...by, tag: by.tag === tag ? null : tag })}>{tag}</button>)}
      </div>
      <p className="hide" role="status">{found.length === 1 ? '1 template' : `${found.length} templates`}</p>
      <div className="rows">
        {found.map((t) => (
          <LibraryRow key={t.id} name={t.name} about={aboutOf(t)} kinds={t.parts.map((p) => p.kind)} tags={t.tags} gone={library && goneFrom(t, library)} open={t.id === openId} onPick={() => onPick(t)} />
        ))}
      </div>
      {!found.length && (
        <div className="empty">
          <h3>No template fits</h3>
          <button type="button" className="btn quiet" onClick={() => onChange(ANY)}>Show all templates</button>
        </div>
      )}
    </div>
  );
}
type RowProps = { name: string; about: string; kinds: SectionKind[]; tags?: string[]; gone?: string[]; /** It is open beside the list. */ open?: boolean; onPick: () => void };
/** One thing of the library, the same in every list of them. */
export const LibraryRow = ({ name, about, kinds, tags = [], gone = [], open, onPick }: RowProps) => (
  <button type="button" className="row template-row" aria-current={open} onClick={onPick}>
    <Colors kinds={kinds} />
    <span><b>{name}</b><span className="muted detail about">{about}</span><Gone names={gone} /></span>
    {tags.length > 0 && <span className="muted detail tags">{tags.join(', ')}</span>}
  </button>
);
/** One thin mark for each kind of training in it. The row says in words what it has. */
function Colors({ kinds }: { kinds: SectionKind[] }) {
  const shown = SECTIONS.filter((s) => kinds.includes(s.id));
  return <span className="colors" aria-hidden="true" title={shown.map((s) => s.name).join(', ')}>{shown.map((s) => <i key={s.id} className={s.id} />)}</span>;
}
export const Gone = ({ names }: { names: string[] }) => (names.length ? <span className="detail gone">{names.join(', ')} {names.length > 1 ? 'are' : 'is'} no longer in your library</span> : null);

/** Tags as words between commas, with the ones in use to tap. */
export function TagsField({ text, known, onChange }: { text: string; known: string[]; onChange: (text: string) => void }) {
  const tags = tagsFrom(text, known);
  return (
    <>
      <label className="field">Tags<input className="in" value={text} onChange={(e) => onChange(e.target.value)} placeholder="HYROX, strength" maxLength={300} autoComplete="off" aria-describedby="tags-hint" /></label>
      <p id="tags-hint" className="muted detail">{tags.length > MOST_TAGS ? `Up to ${MOST_TAGS} tags fit. Take ${tags.length - MOST_TAGS} away.` : 'You can leave this empty. Put a comma between two tags.'}</p>
      {known.length > 0 && (
        <div className="wrap" role="group" aria-label="Tags you use">
          {known.map((tag) => <button key={tag} type="button" className="chip" aria-pressed={tags.includes(tag)} onClick={() => onChange((tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]).join(', '))}>{tag}</button>)}
        </div>
      )}
    </>
  );
}

/** Asks for a name and tags, and keeps the sections under them. */
export function SaveTemplate({ parts, kind = kindOf(parts), name, onSaved, onClose }: { parts: Loose[]; kind?: TemplateKind; name: string; onSaved?: (id: string) => void; onClose: () => void }) {
  const title = `Save the ${kind} as a template`;
  return <Sheet label={title} onClose={onClose}><SheetHead title={title} /><SaveForm parts={parts} kind={kind} start={name} onSaved={onSaved} /></Sheet>;
}
function SaveForm({ parts, kind, start, onSaved }: { parts: Loose[]; kind: TemplateKind; start: string; onSaved?: (id: string) => void }) {
  const me = useMember();
  const toast = useToast();
  const close = useClose();
  const { data = [] } = useTemplates(me.workspaceId);
  const { save } = useTemplateActions(me.workspaceId);
  const [name, setName] = useState(start);
  /** Null until the coach touches the tags, so a template that is replaced keeps its own. */
  const [typed, setTyped] = useState<string | null>(null);
  const [id] = useState(newId);
  const said = name.trim();
  const old = data.find((t) => t.kind === kind && t.name.toLowerCase() === said.toLowerCase());
  const known = tagsIn(data);
  const text = typed ?? old?.tags.join(', ') ?? '';
  const tags = tagsFrom(text, known);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!said) return;
    save.mutate({ id: old?.id ?? id, replace: Boolean(old), kind, tags, name: said, parts }, { onSuccess: () => { toast({ text: `${said} is saved in your templates` }); close(); onSaved?.(old?.id ?? id); } });
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">Name<input ref={startsHere} className="in" value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} maxLength={80} autoComplete="off" /></label>
      <p className="muted detail">{aboutOf({ kind, parts })}</p>
      {old && <p className="detail">You have one with this name. This takes its place, and plans made from it stay as they are.</p>}
      <TagsField text={text} known={known} onChange={setTyped} />
      {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
      <button type="submit" className="btn wide tall" disabled={!said || tags.length > MOST_TAGS || save.isPending}>{old ? 'Replace the template' : 'Save the template'}</button>
    </form>
  );
}
