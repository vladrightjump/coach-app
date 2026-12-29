import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useLibrary, usePeople, useTeams } from '../lib/data.ts';
import { addDays, today, weekOf } from '../lib/days.ts';
import { isPhone, usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { formatLine, markOf } from '../lib/format.ts';
import { ANY, goneFrom, MOST_TAGS, sizeOf, tagsFrom, tagsIn, useTemplateActions, useTemplates, type Template } from '../lib/templates.ts';
import type { Loose } from '../lib/spread.ts';
import { usePartActions, type DaySave } from '../lib/training.ts';
import { letterOf, prescription, timeAndEffort, titleOf } from '../lib/workout.ts';
import { Extras } from '../ui/Extras.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Mark } from '../ui/Mark.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Note } from '../ui/Note.tsx';
import { CloseWith, Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { LibraryHead, useOpened } from './Library.tsx';
import { choicesOf } from './plan/choices.ts';
import { NewSection } from './NewSection.tsx';
import { SendSheet } from './SendSheet.tsx';
import { useMember } from './Shell.tsx';
import { Gone, TagsField, TemplateFinder, TemplateList } from './TemplatesSheet.tsx';

/** Everything the coach saved to use again: to look at, to give to someone, and to keep in order. */
export function Templates() {
  const me = useMember();
  const toast = useToast();
  const templates = useTemplates(me.workspaceId);
  const { data: library } = useLibrary(me.workspaceId);
  const people = usePeople(me.workspaceId);
  const teams = useTeams(me.workspaceId);
  const { hide: archive } = useTemplateActions(me.workspaceId);
  const { saveDay } = usePartActions(me.workspaceId);
  const { open: openId, show, hide } = useOpened('/templates');
  const [by, setBy] = useState(ANY);
  const [writing, setWriting] = useState(false);
  const [doing, setDoing] = useState<'send' | 'edit' | null>(null);

  const needed = [templates, people, teams];
  const all = templates.data ?? [];
  const open = all.find((t) => t.id === openId);
  const failed = (e: unknown) => toast({ text: explain(e) });
  const remove = (t: Template) => archive.mutate({ id: t.id, hidden: true }, {
    onError: failed,
    onSuccess: () => { hide(); toast({ text: `${t.name} deleted`, undo: () => archive.mutate({ id: t.id, hidden: false }, { onError: failed }) }); },
  });
  const sent = (text: string, back: DaySave) => {
    setDoing(null);
    if (isPhone()) hide(); // An open sheet would keep Undo out of reach.
    toast({ text, undo: () => saveDay.mutate(back, { onError: failed }) });
  };
  const monday = weekOf(today())[0]!;
  // A week starts on the next Monday, so none of it is in the past.
  const first = open?.kind !== 'week' || monday === today() ? today() : addDays(monday, 7);
  return (
    <>
      <LibraryHead action={<button type="button" className="btn" onClick={() => setWriting(true)}><Icon name="plus" />New template</button>}>{all.length > 0 && <TemplateFinder by={by} onChange={setBy} />}</LibraryHead>
      {needed.some((q) => q.isError && !q.data) ? <Failed retry={() => needed.forEach((q) => void q.refetch())} /> : needed.some((q) => !q.data) ? <Loading /> : !all.length ? (
        <div className="empty">
          <h2>No templates yet</h2>
          <p className="muted">Write a section, a day or a week once, and save it as a template. A day and a week are saved from the plan. You find them here, ready for anyone.</p>
          <Link to="/plan" className="btn quiet">Open the plan</Link>
        </div>
      ) : (
        <div className="library">
          <TemplateList all={all} library={library} by={by} onChange={setBy} openId={open?.id} onPick={(t) => show(t.id)} />
          {open
            ? <Opened key={open.id} template={open} gone={library ? goneFrom(open, library) : []} onSend={() => setDoing('send')} onEdit={() => setDoing('edit')} onDelete={() => remove(open)} deleting={archive.isPending} onClose={hide} />
            : <aside className="panel idle template-panel"><h2>Pick a template</h2><p className="muted">You see it here as a client would, and can add it to a plan.</p></aside>}
        </div>
      )}
      {writing && <NewSection what="template" onSaved={(id) => { setWriting(false); show(id); }} onClose={() => setWriting(false)} />}
      {open && doing === 'edit' && <Sheet label="Name and tags" onClose={() => setDoing(null)}><SheetHead title="Name and tags" /><EditForm template={open} what={open.kind} taken={all.filter((t) => t.kind === open.kind)} known={tagsIn(all)} /></Sheet>}
      {open && doing === 'send' && (
        <SendSheet verb="Add" what={open.name} sections={open.parts} first={first} to={[]} choices={choicesOf(me.userId, people.data?.members ?? [], teams.data)}
          onSent={sent} onClose={() => setDoing(null)} />
      )}
    </>
  );
}

type OpenedProps = { template: Template; gone: string[]; onSend: () => void; onEdit: () => void; onDelete: () => void; deleting: boolean; onClose: () => void };
/** A sheet over the list on phones, a panel beside it on desktop. */
function Opened(props: OpenedProps) {
  const { template, onClose } = props;
  if (usePhone()) return <Sheet label={template.name} className="full template-panel" onClose={onClose}><Inside {...props} /></Sheet>;
  return <aside className="panel template-panel" aria-label={template.name}><CloseWith value={onClose}><Inside {...props} /></CloseWith></aside>;
}
/** One saved section, as it is written. */
export function WrittenSection({ letter, part: p }: { letter: string; part: Loose }) {
  const { unit } = useMember().settings;
  return (
    <div className={`card part ${p.kind}`}>
      <span className="part-top"><b><Mark>{letter}</Mark>{titleOf(p)}</b><span className="muted detail">{timeAndEffort(p)}<Marks has={p.score === 'done' ? [] : ['score']} /></span></span>
      {formatLine(p) && <span className="detail"><b>{formatLine(p)}</b></span>}
      {p.items.map((i, at) => <span key={i.id} className="line"><span><Mark>{markOf(p, letter, at)}</Mark>{i.name}</span><span>{prescription(i, undefined, unit)}</span></span>)}
      {p.note && <Note className="detail" text={p.note} />}
      <Extras part={p} />
    </div>
  );
}
function Inside({ template: t, gone, onSend, onEdit, onDelete, deleting }: OpenedProps) {
  const days = [...new Set(t.parts.map((p) => p.offset))].sort((a, b) => a - b);
  return (
    <>
      <SheetHead title={t.name} />
      <p className="muted detail">{[sizeOf(t), t.tags.join(', ')].filter(Boolean).join(', ')}</p>
      <Gone names={gone} />
      {days.map((d) => (
        <section key={d} aria-label={t.kind === 'week' ? `Day ${d + 1}` : t.name}>
          {t.kind === 'week' && <h3>Day {d + 1}</h3>}
          {t.parts.filter((p) => p.offset === d).map((p, n) => (
            <WrittenSection key={n} letter={letterOf(n)} part={p} />
          ))}
        </section>
      ))}
      <button type="button" className="btn quiet alert" disabled={deleting} onClick={onDelete}><Icon name="trash" size={18} />Delete</button>
      <div className="template-actions">
        <button type="button" className="btn" onClick={onSend}>Add to the plan</button>
        <button type="button" className="btn quiet" onClick={onEdit}>Name and tags</button>
      </div>
    </>
  );
}

type Named = Pick<Template, 'id' | 'name' | 'tags'>;
/** Another name or other tags for something saved. `taken` has the ones that can't get the same name. */
export function EditForm({ template, what, taken: others, known }: { template: Named; what: string; taken: Named[]; known: string[] }) {
  const me = useMember();
  const close = useClose();
  const { rename } = useTemplateActions(me.workspaceId);
  const [name, setName] = useState(template.name);
  const [text, setText] = useState(template.tags.join(', '));
  const tags = tagsFrom(text, known);
  const said = name.trim();
  // Saving under a name replaces the template that has it, so two can't share one.
  const taken = others.some((t) => t.id !== template.id && t.name.toLowerCase() === said.toLowerCase());
  function submit(e: FormEvent) {
    e.preventDefault();
    rename.mutate({ id: template.id, name: said, tags }, { onSuccess: close });
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">Name<input className="in" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" /></label>
      {taken && <p className="detail" role="status">Another {what} has this name. Choose a different one.</p>}
      <TagsField text={text} known={known} onChange={setText} />
      {rename.isError && <p className="alert detail" role="alert">{explain(rename.error)}</p>}
      <button type="submit" className="btn wide tall" disabled={!said || taken || tags.length > MOST_TAGS || rename.isPending}>Save</button>
    </form>
  );
}
