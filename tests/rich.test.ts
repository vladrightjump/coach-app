import { describe, expect, it } from 'vitest';
import { addressOf, divide, linkTo, parse, plain, restyle, type Edit } from '../src/lib/rich.ts';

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

describe('writing marks', () => {
  /** The selection is between two bars, or the caret at one. */
  const at = (s: string): Edit => { const from = s.indexOf('|'); const rest = s.replace('|', ''); const to = rest.indexOf('|'); return { text: rest.replace('|', ''), from, to: to < 0 ? from : to }; };
  const show = ({ text: t, from, to }: Edit) => (from === to ? `${t.slice(0, from)}|${t.slice(from)}` : `${t.slice(0, from)}|${t.slice(from, to)}|${t.slice(to)}`);
  it('makes the selection bold or italic, and plain again', () => {
    expect(show(restyle(at('Go |slow| now'), 'bold'))).toBe('Go **|slow|** now');
    expect(show(restyle(at('Go **|slow|** now'), 'bold'))).toBe('Go |slow| now');
    expect(show(restyle(at('Go |**slow**| now'), 'bold'))).toBe('Go |slow| now');
    expect(show(restyle(at('Go |slow |now'), 'italic'))).toBe('Go _|slow|_ now');
    expect(show(restyle(at('Go **|slow|** now'), 'italic'))).toBe('Go **_|slow|_** now');
    expect(show(restyle(at('Go **_|slow|_** now'), 'bold'))).toBe('Go |_slow_| now');
  });
  it('takes the whole word when there is no selection, or when half a word would stay plain', () => {
    expect(show(restyle(at('Go sl|ow'), 'bold'))).toBe('Go **|slow|**');
    expect(show(restyle(at('Go |slo|w'), 'italic'))).toBe('Go _|slow|_');
    expect(show(restyle(at('Go | now'), 'bold'))).toBe('Go **|** now');
  });
  it('marks each line by itself, so all of them show', () => {
    const { text: made } = restyle(at('|one\n\n---\ntwo|'), 'bold');
    expect(made).toBe('**one**\n\n---\n**two**');
    expect(restyle({ text: made, from: 0, to: made.length }, 'bold').text).toBe('one\n\n---\ntwo');
  });
  it('writes a link that is read as one', () => {
    expect(show(linkTo(at('See |this video|.'), 'https://a.b/c_(d'))).toBe('See [this video](https://a.b/c_%28d)|.');
    expect(linkTo(at('|'), 'https://www.a.b/').text).toBe('[a.b](https://www.a.b/)');
    expect(plain(linkTo(at('|a [b] c|'), 'https://a.b/').text)).toBe('a b c');
  });
  it('takes only addresses that are safe to open', () => {
    expect(addressOf(' youtu.be/abc ')).toBe('https://youtu.be/abc');
    expect(addressOf('https://a.b/c')).toBe('https://a.b/c');
    for (const bad of ['', 'hello', 'http://a.b', 'javascript:alert(1)', 'data:text/html,hi', 'https://me:pw@a.b', 'two words.com']) expect(addressOf(bad)).toBeNull();
  });
  it('puts a dividing line under the line of the caret', () => {
    expect(show(divide(at('on|e\ntwo')))).toBe('one\n---\n|two');
    expect(show(divide(at('one|')))).toBe('one\n---\n|');
    expect(show(divide(at('|')))).toBe('---\n|');
  });
});
