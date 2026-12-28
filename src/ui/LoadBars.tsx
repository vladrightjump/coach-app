import { changeOf } from '../lib/load.ts';

/** How heavy a day is, next to the heaviest of its week. A day without a load has an empty bar and no number, because that isn't the same as easy. */
export function LoadBar({ load, top }: { load: number | null; top: number }) {
  return (
    <span className="load-bar">
      <span aria-hidden="true">{load !== null && <i style={{ width: `${Math.max(8, (load / Math.max(1, top)) * 100)}%` }} />}</span>
      {load !== null && <small><span className="hide">Load </span><span>{load}</span></small>}
    </span>
  );
}

/** "Load 1075, 12% more than the week before". */
export function LoadLine({ load, before }: { load: number; before: number | null }) {
  const change = changeOf(load, before);
  return <p className="detail muted load-line"><b>Load {load}</b>{change && <span> {change}</span>}</p>;
}
