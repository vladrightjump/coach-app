import { useState, type FormEvent } from 'react';
import { explain } from '../lib/errors.ts';
import type { Loose } from '../lib/spread.ts';
import { aboutOf, findTemplates, goneFrom, KIND_NAMES, kindOf, useTemplateActions, useTemplates, type Template, type TemplateKind } from '../lib/templates.ts';
import { useLibrary } from '../lib/data.ts';
import { newId } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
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
/** Everything the coach saved to use again. */
export function TemplatesSheet({ kinds, onPick, keep, onClose }: Props) {
  const me = useMember();
  const toast = useToast();
  const { data, isError, refetch } = useTemplates(me.workspaceId);
  const { data: library } = useLibrary(me.workspaceId);
  const { hide } = useTemplateActions(me.workspaceId);
  const [text, setText] = useState('');
  const all = (data ?? []).filter((t) => kinds.includes(t.kind));
  const found = findTemplates(all, text);
  const failed = (e: unknown) => toast({ text: explain(e) });
  const remove = (t: Template) => hide.mutate({ id: t.id, hidden: true }, { onError: failed, onSuccess: () => toast({ text: `${t.name} deleted`, undo: () => hide.mutate({ id: t.id, hidden: false }, { onError: failed }) }) });
  return (
    <Sheet label="Templates" className="full" onClose={onClose}>
      <SheetHead title="Templates" />
      {isError && !data ? <Failed retry={() => void refetch()} /> : !data ? <Loading /> : (
        <div className="ready templates">
          {all.length > 5 && <input type="search" className="in" aria-label="Find a template" placeholder="Name or exercise" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />}
          {kinds.map((k) => {
            const some = found.filter((t) => t.kind === k);
            return some.length > 0 && (
              <section key={k} aria-label={KIND_NAMES[k]}>
                {kinds.length > 1 && <h3>{KIND_NAMES[k]}</h3>}
                {some.map((t) => {
                  const gone = library ? goneFrom(t, library) : [];
                  return (
                    <div key={t.id} className="row">
                      <button type="button" onClick={() => onPick(t)}><span><b>{t.name}</b><span className="muted detail">{aboutOf(t)}</span>{gone.length > 0 && <span className="muted detail">{gone.join(', ')} {gone.length > 1 ? 'are' : 'is'} no longer in your library</span>}</span><Icon name="plus" size={20} /></button>
                      <button type="button" className="ic" aria-label={`Delete the template ${t.name}`} onClick={() => remove(t)}><Icon name="trash" size={20} /></button>
                    </div>
                  );
                })}
              </section>
            );
          })}
          {!found.length && <p className="muted">{all.length ? 'No template has that in it.' : 'Nothing saved yet. Write a section, a day or a week once, save it, and add it again here.'}</p>}
          {keep && <button type="button" className="btn quiet wide" onClick={keep.onKeep}><Icon name="plus" size={20} />{keep.label}</button>}
        </div>
      )}
    </Sheet>
  );
}

/** Asks for a name, and keeps the sections under it. */
export function SaveTemplate({ parts, kind = kindOf(parts), name, onClose }: { parts: Loose[]; kind?: TemplateKind; name: string; onClose: () => void }) {
  const title = `Save the ${kind} as a template`;
  return <Sheet label={title} onClose={onClose}><SheetHead title={title} /><SaveForm parts={parts} kind={kind} start={name} /></Sheet>;
}
function SaveForm({ parts, kind, start }: { parts: Loose[]; kind: TemplateKind; start: string }) {
  const me = useMember();
  const toast = useToast();
  const close = useClose();
  const { data = [] } = useTemplates(me.workspaceId);
  const { save } = useTemplateActions(me.workspaceId);
  const [name, setName] = useState(start);
  const [id] = useState(newId);
  const said = name.trim();
  const old = data.find((t) => t.kind === kind && t.name.toLowerCase() === said.toLowerCase());
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!said) return;
    save.mutate({ id: old?.id ?? id, replace: Boolean(old), kind, tags: old?.tags ?? [], name: said, parts }, { onSuccess: () => { toast({ text: `${said} is saved in your templates` }); close(); } });
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">Name<input className="in" value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} maxLength={80} autoComplete="off" autoFocus /></label>
      <p className="muted detail">{aboutOf({ kind, parts })}</p>
      {old && <p className="detail">You have one with this name. This takes its place, and plans made from it stay as they are.</p>}
      {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
      <button type="submit" className="btn wide tall" disabled={!said || save.isPending}>{old ? 'Replace the template' : 'Save the template'}</button>
    </form>
  );
}
