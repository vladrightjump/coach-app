import { usePhone } from '../../lib/device.ts';
import type { Layers } from '../../lib/layers.ts';
import { Segment } from '../../ui/Segment.tsx';
import { useClose } from '../../ui/Sheet.tsx';
import { Menu, type MenuItem } from '../../ui/Menu.tsx';
import { layerItems } from './ShowMenu.tsx';

/** What can be done with the shown week. An action that is left out can't be used now, so it isn't in the menu. */
export type Actions = { onToday?: (() => void) | false; onSelect?: (() => void) | false; onAdd: () => void; onKeep?: (() => void) | false; onProgram?: (() => void) | false; onCopyLast?: (() => void) | false; onWhen?: (() => void) | false; /** Opens what stands beside the plan. */ beside: { name: string; onPick: () => void }; /** What is set for it, in a few words. */ when?: string; onPhase: () => void; phase?: string; onPrint?: (() => void) | false; /** The week has sections that people don't see yet. */ hides?: boolean };
type Props = { actions: Actions; loading: boolean; month: boolean; onView: (view: 'week' | 'month') => void; layers: Layers };

export function MoreMenu({ actions: { onToday, onSelect, onAdd, onKeep, onProgram, onCopyLast, onWhen, when, onPhase, phase, onPrint, hides, beside }, loading, month, onView, layers }: Props) {
  const phone = usePhone();
  const lines: (MenuItem | false | undefined)[] = [
    // On a phone the title row has no room for it.
    phone && onToday && { name: month ? 'Go to this month' : 'Go to this week', icon: 'today', onPick: onToday },
    phone && { ...beside, icon: 'person' },
    onSelect && { name: 'Select', icon: 'check', onPick: onSelect },
    { name: 'Add a template', icon: 'plus', onPick: onAdd },
    onKeep && { name: 'Save this week as a template', icon: 'library', onPick: onKeep },
    onProgram && { name: 'Make a program from this week', icon: 'library', onPick: onProgram },
    onCopyLast && { name: 'Copy last week here', icon: 'copy', onPick: onCopyLast },
    onWhen && { name: 'When they see it', icon: 'clock', detail: when, onPick: onWhen },
    { name: 'Training phase', icon: 'flag', detail: phase, onPick: onPhase },
    onPrint && { name: 'Print this week', icon: 'print', detail: hides ? "Also what people don't see yet" : 'Or save it as a PDF', onPick: onPrint },
    ...(phone ? layerItems(layers, month).map((l, i) => ({ ...l, divider: i === 0 })) : []),
  ];
  return <Menu name="More" icon="more" small disabled={loading} items={lines.filter((l) => l !== undefined && l !== false)} top={<ViewChoice month={month} onView={onView} />} />;
}

/** Closes the sheet it stands in, if there is one. */
export function ViewChoice({ month, onView }: Pick<Props, 'month' | 'onView'>) {
  const close = useClose();
  return <Segment label="Week or month" options={[{ value: 'week', name: 'Week' }, { value: 'month', name: 'Month' }]} value={month ? 'month' : 'week'} onChange={(v) => { onView(v); close(); }} />;
}
