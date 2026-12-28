import { useState } from 'react';
import type { IconName } from '../ui/Icon.tsx';

/** What the plan can show or leave out. A new layer is one more line, and is on until someone turns it off. */
export const LAYERS = [
  { id: 'exercises', name: 'Exercises', icon: 'weights' },
  { id: 'results', name: 'Results', icon: 'check' },
  { id: 'load', name: 'Load', icon: 'chart' },
] as const satisfies readonly { id: string; name: string; icon: IconName }[];
export type Layer = (typeof LAYERS)[number]['id'];

const KEY = 'plan-hidden';
/** The layers that are turned off. A matter of taste, so it stays on this device. */
export function useLayers() {
  const [hidden, setHidden] = useState<string[]>(() => (localStorage.getItem(KEY) ?? '').split(' ').filter(Boolean));
  return {
    shows: (layer: Layer) => !hidden.includes(layer),
    turn: (layer: Layer, on: boolean) => {
      const next = on ? hidden.filter((l) => l !== layer) : [...hidden, layer];
      localStorage.setItem(KEY, next.join(' '));
      setHidden(next);
    },
  };
}
export type Layers = ReturnType<typeof useLayers>;
