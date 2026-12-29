import { LAYERS, type Layers } from '../../lib/layers.ts';
import { Menu, type MenuItem } from '../../ui/Menu.tsx';

/** A switch for each layer. A month has only names, so exercises and results can't be shown in it. */
export const layerItems = ({ shows, turn }: Layers, month: boolean): MenuItem[] =>
  LAYERS.filter((l) => !month || l.id === 'load').map(({ id, name, icon }) => ({ name, icon, on: shows(id), onSwitch: (on) => turn(id, on) }));

export const ShowMenu = ({ layers, month }: { layers: Layers; month: boolean }) => <Menu name="Show" icon="eye" items={layerItems(layers, month)} />;
