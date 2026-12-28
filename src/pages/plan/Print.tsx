import type { Ref } from 'react';
import { createPortal } from 'react-dom';
import { dayMonth, dayNumber, shortWeekday } from '../../lib/days.ts';
import { formatLine, markOf } from '../../lib/format.ts';
import { plain } from '../../lib/rich.ts';
import type { Unit } from '../../lib/units.ts';
import { hasVersions, versionsOf } from '../../lib/versions.ts';
import { letterOf, prescription, timeAndEffort, titleOf, type Item, type Part } from '../../lib/workout.ts';
import './print.css';

type Theirs = { /** The section with their own times and paces. */ tell: (p: Part) => Part; best: Map<string, number>; body: number | null | undefined; unit: Unit };
type Props = Theirs & { ref: Ref<HTMLDivElement>; name: string; days: string[]; parts: Part[] };

/** The week on paper, as a table, so the days stand on top of the second page too. Nobody sees it on the screen. */
export function Print({ ref, name, days, parts, ...theirs }: Props) {
  return createPortal(
    <div ref={ref} className="print-week">
      <table>
        <thead>
          <tr><th colSpan={7}><div><h1>{name}</h1><span>{dayMonth(days[0]!)} to {dayMonth(days[6]!)}</span></div></th></tr>
          <tr>{days.map((d) => <th key={d} scope="col">{shortWeekday(d)} {dayNumber(d)}</th>)}</tr>
        </thead>
        <tbody>
          <tr>{days.map((d) => <td key={d}>{parts.filter((p) => p.day === d).map((p, n) => <Printed key={p.id} part={p} letter={letterOf(n)} {...theirs} />)}</td>)}</tr>
        </tbody>
      </table>
    </div>,
    document.body,
  );
}

/** A line doesn't end between a number and what it counts. */
const together = (line: string) => line.replace(/ × /g, '\u00a0×\u00a0').replace(/(\d) (?=(kg|lb|km|m|min|s|cal)\b)/g, '$1\u00a0');

function Printed({ part, letter, tell, best, body, unit }: Theirs & { part: Part; letter: string }) {
  const p = tell(part);
  const lines = (items: Item[]) => items.map((i, at) => {
    // Only a minute or a round says when an exercise comes.
    const mark = markOf({ ...p, items }, '', at);
    return <p key={i.id}>{together([Number(mark) ? '' : mark, i.name, prescription(i, best.get(i.exercise_id), unit, body)].filter(Boolean).join(' '))}</p>;
  });
  return (
    <section className={`edge-${p.kind}`}>
      <h2>{letter} {titleOf(p)}</h2>
      {timeAndEffort(p) && <p>{timeAndEffort(p)}</p>}
      {formatLine(p) && <p>{formatLine(p)}</p>}
      {hasVersions(p) ? versionsOf(p).map((v) => <div key={v.id}><h3>{v.name}</h3>{lines(v.items)}</div>) : lines(p.items)}
      {p.note && <p className="lines">{plain(p.note)}</p>}
      {p.tips && <p className="lines"><b>Tips:</b> {plain(p.tips)}</p>}
    </section>
  );
}

/** A4 on its side without its edges, in the 96 dots per inch that browsers count with. */
const HEIGHT = (190 / 25.4) * 96;
/** Picks the size of the letters, in points: on one page when they stay easy to read, or else on two. */
export function fit(paper: HTMLElement) {
  const fits = (size: number, pages: number) => {
    paper.style.fontSize = `${size}pt`;
    const height = (el: Element) => el.getBoundingClientRect().height;
    const [head, body] = [height(paper.querySelector('thead')!), height(paper.querySelector('tbody')!)];
    // A section that doesn't fit under the others goes to the next page whole.
    const left = pages > 1 ? Math.max(...[...paper.querySelectorAll('section')].map(height)) : 0;
    return body + left <= pages * (HEIGHT - head) - 4;
  };
  if (![9, 8].some((size) => fits(size, 1))) [9, 8, 7, 6, 5].some((size) => fits(size, 2));
}
