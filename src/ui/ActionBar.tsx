import { Icon, type IconName } from './Icon.tsx';

type Props = {
  /** What a screen reader calls the bar, such as "Ticked sections". */
  label: string;
  /** Such as "4 sections". On a phone the title of the page shows it, and the bar only says it to a screen reader. */
  count: string;
  actions: readonly { name: string; /** What a screen reader says, when the name on the button is only its start. */ full?: string; icon: IconName; disabled?: boolean; onPick: () => void }[];
  /** Why something can't be used now. */
  note?: string;
  /** The name of the close button. On a phone the page has a Done button at the top instead. */
  stop: string;
  onStop: () => void;
};

/** What can be done with the things that are ticked. On a phone it takes the place of the tab bar. */
export function ActionBar({ label, count, actions, note, stop, onStop }: Props) {
  return (
    <div className="action-bar" role="region" aria-label={label}>
      {note && <p>{note}</p>}
      <b aria-live="polite">{count}</b>
      <div>
        {actions.map((a) => <button key={a.name} type="button" aria-label={a.full} disabled={a.disabled} onClick={a.onPick}><Icon name={a.icon} size={20} />{a.name}</button>)}
      </div>
      <button type="button" className="stop" aria-label={stop} onClick={onStop}><Icon name="x" size={20} /></button>
    </div>
  );
}

/** The same bar with words and one button, such as "4 sections copied" and Clear. */
export function WordsBar({ words, action, onAct }: { words: string; action: string; onAct: () => void }) {
  return <div className="action-bar words"><b role="status">{words}</b><button type="button" onClick={onAct}>{action}</button></div>;
}
