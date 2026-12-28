import { createElement as el } from 'react';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The parts ask the browser how wide the screen is as soon as they load.
vi.hoisted(() => {
  const listen = () => {};
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener: listen, removeEventListener: listen }), addEventListener: listen });
});
import { ActionBar, WordsBar } from '../src/ui/ActionBar.tsx';
import { Marks } from '../src/ui/Marks.tsx';
import { stepTo } from '../src/ui/Menu.tsx';
import { Runway } from '../src/ui/Runway.tsx';
import { SettingRow } from '../src/ui/SettingRow.tsx';

describe('the keys of a menu', () => {
  it('move one line, and stop at both ends', () => {
    expect(stepTo('ArrowDown', 0, 6)).toBe(1);
    expect(stepTo('ArrowDown', 6, 6)).toBe(6);
    expect(stepTo('ArrowUp', 3, 6)).toBe(2);
    expect(stepTo('ArrowUp', 0, 6)).toBe(0);
  });
  it('jump to the first and the last line', () => {
    expect(stepTo('Home', 4, 6)).toBe(0);
    expect(stepTo('End', 1, 6)).toBe(6);
  });
  it('leave every other key alone', () => {
    for (const key of ['Tab', 'Escape', 'Enter', 'a']) expect(stepTo(key, 2, 6)).toBeNull();
  });
});

describe('marks on a section', () => {
  const names = (has: Parameters<typeof Marks>[0]['has']) => [...html(el(Marks, { has })).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  it('have a name each, in the same order everywhere', () => expect(names(['media', 'score', 'tips'])).toEqual(['Score', 'Tips', 'Pictures and videos']));
  it('are only there for what the section has', () => {
    expect(names(['tips'])).toEqual(['Tips']);
    expect(html(el(Marks, { has: [] }))).toBe('');
  });
});

it('a runway says in words what its color means', () => {
  const said = html(el(Runway, { state: 'soon', words: 'Until tomorrow' }));
  expect(said).toContain('data-state="soon"');
  expect(said).toContain('Until tomorrow');
});

it('a line in the settings says its name and what is set', () => {
  expect(html(el(SettingRow, { name: 'Score', value: 'Time, and calories', page: 'score' })).replace(/<[^>]+>/g, '')).toBe('Score Time, and calories');
});

describe('the bar for ticked sections', () => {
  const none = () => {};
  it('says the count aloud, and names its close button', () => {
    const bar = html(el(ActionBar, { label: 'Ticked sections', count: '4 sections', stop: 'Stop ticking', onStop: none, actions: [{ name: 'Copy', icon: 'copy', onPick: none }, { name: 'Delete', icon: 'trash', disabled: true, onPick: none }] }));
    expect(bar).toContain('<b aria-live="polite">4 sections</b>');
    expect(bar).toContain('aria-label="Stop ticking"');
    expect(bar.match(/disabled=""/g)).toHaveLength(1);
  });
  it('has a form with words and one button', () => {
    const bar = html(el(WordsBar, { words: '4 sections copied', action: 'Clear', onAct: none }));
    expect(bar).toContain('4 sections copied');
    expect(bar.match(/<button/g)).toHaveLength(1);
  });
});
