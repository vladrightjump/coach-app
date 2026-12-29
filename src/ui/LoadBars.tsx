import { changeOf } from '../lib/load.ts';

/** How heavy a day is, next to `top`. A day without a load has no number, and `none` says why when it isn't a day of rest. */
export function LoadBar({ load, top, none }: { load: number | null; top: number; none: string }) {
  if (load === null && none) return <span className="load-bar"><small>{none}</small></span>;
  return (
    <span className="load-bar">
      <Bar load={load} top={top} />
      {load !== null && <small><span className="hide">Load </span><span>{load}</span></small>}
    </span>
  );
}
const Bar = ({ load, top }: { load: number | null; top: number }) => <span aria-hidden="true">{load !== null && <i style={{ width: `${Math.min(100, Math.max(8, (load / top) * 100))}%` }} />}</span>;
const AimBar = (props: { load: number | null; top: number }) => <span className="load-bar"><Bar {...props} /></span>;

type Week = { load: number | null; /** What the week should have. */ aim: number | null };
/** "Load 1075 of 1500, 12% more than the week before". Without an aim there is no bar, because nothing says what is full. */
export function LoadLine({ load, before, aim }: Week & { before: number | null }) {
  const change = changeOf(load, before);
  if (load === null) return aim && <p className="detail muted load-line"><AimBar load={null} top={aim} />Load to aim for: <b>{aim}</b></p>;
  return <p className="detail muted load-line">{aim && <AimBar load={load} top={aim} />}<b>Load {load}</b>{aim && ` of ${aim}`}{change && <span>{aim && ','} {change}</span>}</p>;
}

/** The load of a week in a month, where a phone has room for one number. */
export function WeekLoad({ load, aim, phone }: Week & { phone: boolean }) {
  if (load === null && !aim) return null;
  return (
    <div className="week-load">
      {(load !== null || !phone) && <small className="muted"><span className={phone ? 'hide' : undefined}>Load </span>{load ?? 0}</small>}
      {aim && <><AimBar load={load} top={aim} /><small className={phone ? 'hide' : 'muted'}>of {aim}</small></>}
    </div>
  );
}
