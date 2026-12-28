import { Icon } from './Icon.tsx';
import { usePages } from './PagedSheet.tsx';

type Props = { name: string; value: string } & ({ /** Of the `PagedSheet` around it. */ page: string } | { onOpen: () => void });
/** One line of settings: its name, what is set, and the page or sheet it opens. */
export function SettingRow({ name, value, ...to }: Props) {
  const { open } = usePages();
  return (
    <button type="button" className="setting-row" data-page={'page' in to ? to.page : undefined} onClick={() => ('page' in to ? open(to.page) : to.onOpen())}>
      <b>{name}</b> <span><span className="cut">{value}</span><Icon name="right" size={18} /></span>
    </button>
  );
}
