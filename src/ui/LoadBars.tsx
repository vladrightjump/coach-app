import { changeOf } from '../lib/load.ts';

/** How heavy a day is, next to `top`. A day without a load has no number, and `none` says why when it isn't a day of rest. */
export function LoadBar({ load, top, none }: { load: number | null; top: number; none: string }) {
  if (load === null && none) return <span className="load-bar"><small>{none}</small></span>;
  return (
    <span className="load-bar">
      <span aria-hidden="true">{load !== null && <i style={{ width: `${Math.max(8, (load / top) * 100)}%` }} />}</span>
      {load !== null && <small><span className="hide">Load </span><span>{load}</span></small>}
    </span>
  );
}

/** "Load 1075, 12% more than the week before". */
export function LoadLine({ load, before }: { load: number; before: number | null }) {
  const change = changeOf(load, before);
  return <p className="detail muted load-line"><b>Load {load}</b>{change && <span> {change}</span>}</p>;
}
