import { useState, type FormEvent } from 'react';
import { explain } from '../../lib/errors.ts';
import { useLabelActions, useLabels, type Label } from '../../lib/labels.ts';
import { Icon } from '../../ui/Icon.tsx';
import { PagedSheet, usePages } from '../../ui/PagedSheet.tsx';
import { useClose } from '../../ui/Sheet.tsx';
import { Failed, Loading } from '../../ui/State.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { useMember } from '../Shell.tsx';

const LONGEST = 40;
type Props = { title: string; /** Who gets the labels. */ people: string[]; onClose: () => void };

/** Puts labels on people and takes them off. A new label is made here, and an old one gets another name or goes away. */
export function LabelSheet({ title, people, onClose }: Props) {
  const me = useMember();
  const labels = useLabels(me.workspaceId);
  const pages = Object.fromEntries((labels.data ?? []).map((l) => [l.id, { title: 'Change the label', content: <Change label={l} /> }]));
  return (
    <PagedSheet title={title} pages={pages} onClose={onClose}>
      {labels.data ? <Choose labels={labels.data} people={people} /> : labels.isError ? <Failed retry={() => void labels.refetch()} /> : <Loading />}
    </PagedSheet>
  );
}

function Choose({ labels, people }: { labels: Label[]; people: string[] }) {
  const me = useMember();
  const toast = useToast();
  const { save, give } = useLabelActions(me.workspaceId);
  const { open } = usePages();
  const [name, setName] = useState('');
  function add(e: FormEvent) {
    e.preventDefault();
    save.mutate({ id: null, name, people }, { onSuccess: () => setName('') });
  }
  return (
    <div className="stack">
      {labels.length ? (
        <ul className="rows label-rows">
          {labels.map((l) => {
            const have = people.filter((p) => l.people.includes(p)).length;
            const all = have === people.length;
            return (
              <li key={l.id}>
                <button type="button" className="row" role="checkbox" aria-checked={all || (have ? 'mixed' : false)} onClick={() => give.mutate({ label: l, people, on: !all }, { onError: (e) => toast({ text: explain(e) }) })}>
                  <span className="check"><Icon name={have && !all ? 'minus' : 'check'} size={16} /></span>
                  <span><b>{l.name}</b>{have > 0 && !all && <span className="muted detail">{have} of these {people.length} {have === 1 ? 'has' : 'have'} it</span>}</span>
                </button>
                <button type="button" className="ic" aria-label={`Change ${l.name}`} data-page={l.id} onClick={() => open(l.id)}><Icon name="edit" /></button>
              </li>
            );
          })}
        </ul>
      ) : <p className="muted">A label puts people who train alike together, such as At home or Race. Only coaches see it.</p>}
      <form className="stack" onSubmit={add}>
        <label className="field">New label
          <span className="inline"><input className="in" value={name} onChange={(e) => setName(e.target.value)} required maxLength={LONGEST} pattern=".*\S.*" autoComplete="off" autoCapitalize="sentences" enterKeyHint="done" /><button className="btn" disabled={save.isPending}>Add</button></span>
        </label>
        {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
      </form>
    </div>
  );
}

function Change({ label }: { label: Label }) {
  const me = useMember();
  const toast = useToast();
  const { save, remove } = useLabelActions(me.workspaceId);
  const { back } = usePages();
  const close = useClose();
  const [name, setName] = useState(label.name);
  const failed = (e: unknown) => toast({ text: explain(e) });
  const busy = save.isPending || remove.isPending;
  const { people } = label;
  // This page is gone with the label, before the answer is here. The sheet closes, because Undo can't be reached behind it.
  const drop = () => void remove.mutateAsync(label.id).then(() => {
    toast({ text: `${label.name} deleted`, undo: () => void save.mutateAsync({ id: null, name: label.name, people }).catch(failed) });
    close();
  }, failed);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: label.id, name }, { onSuccess: back }); }}>
      <label className="field">Name<input className="in" value={name} onChange={(e) => setName(e.target.value)} required maxLength={LONGEST} pattern=".*\S.*" autoComplete="off" /></label>
      {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
      <button className="btn wide tall" disabled={busy}>Save</button>
      <button type="button" className="btn quiet wide alert" disabled={busy} onClick={drop}><Icon name="trash" size={18} />Delete the label</button>
      <p className="muted detail">{people.length ? `${people.length} ${people.length === 1 ? 'person has' : 'people have'} it. Deleting takes it off them, and their plans stay the same.` : 'Nobody has it now.'}</p>
    </form>
  );
}
