import { Icon } from './Icon.tsx';
import { usePages } from './PagedSheet.tsx';

/** One line of settings: its name, what is set, and the page of the `PagedSheet` around it that it opens. */
export function SettingRow({ name, value, page }: { name: string; value: string; page: string }) {
  const { open } = usePages();
  return (
    <button type="button" className="setting-row" data-page={page} onClick={() => open(page)}>
      <b>{name}</b> <span><span className="cut">{value}</span><Icon name="right" size={18} /></span>
    </button>
  );
}
