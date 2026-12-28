import { expect, it } from 'vitest';
import { parse, plain } from '../src/lib/rich.ts';

const text = (...spans: object[]) => [{ kind: 'text', spans }];

it('shows notes from before as they were', () => {
  for (const note of ['3 rounds\n200 m easy\n10 air squats', '5 * 5, then 3 ** 2', 'snake_case_name and 2_000', '_____ kg', '** heavy', '- one\n- two', 'a -- b', '[later] (maybe)', '<b>not bold</b> & "quotes"'])
    expect(parse(note)).toEqual(text({ text: note }));
  expect(parse('')).toEqual([]);
});
it('reads bold, italic and both', () => {
  expect(parse('Go **slow** and _sit back_.')).toEqual(text({ text: 'Go ' }, { text: 'slow', bold: true }, { text: ' and ' }, { text: 'sit back', italic: true }, { text: '.' }));
  expect(parse('**all _of_ it**')).toEqual(text({ text: 'all ', bold: true }, { text: 'of', bold: true, italic: true }, { text: ' it', bold: true }));
  expect(parse('**one\ntwo**')).toEqual(text({ text: '**one\ntwo**' }));
});
it('reads links to https, also inside bold and with brackets in them', () => {
  expect(parse('See [the _video_](https://youtu.be/a_b_c)')).toEqual(text({ text: 'See ' }, { text: 'the ', href: 'https://youtu.be/a_b_c' }, { text: 'video', italic: true, href: 'https://youtu.be/a_b_c' }));
  expect(parse('**[x](https://a.b/c_(d))**')).toEqual(text({ text: 'x', bold: true, href: 'https://a.b/c_(d)' }));
});
it('never makes anything of other links or of HTML', () => {
  for (const bad of ['[x](javascript:alert(1))', '[x](http://a.b)', '[x](data:text/html,hi)', '[x](//a.b)', '[x](https://)', '[x](https://a.b" onclick="x)', '<img src=x onerror=alert(1)>']) expect(parse(bad)).toEqual(text({ text: bad }));
});
it('reads a line of dashes as a dividing line', () => {
  expect(parse('Warm up\n---\nWork\n\n---')).toEqual([{ kind: 'text', spans: [{ text: 'Warm up' }] }, { kind: 'rule' }, { kind: 'text', spans: [{ text: 'Work\n' }] }, { kind: 'rule' }]);
  expect(parse('---')).toEqual([{ kind: 'rule' }]);
});
it('takes no time with a long note full of marks', () => {
  const start = performance.now();
  for (const one of ['**a', '_a', '[a](https://', '**_', '[']) parse(one.repeat(4000 / one.length));
  expect(performance.now() - start).toBeLessThan(500);
});
it('gives the words alone, for one line', () => {
  expect(plain('**Hard** _today_\n---\nSee [this](https://a.b)')).toBe('Hard today\nSee this');
});
