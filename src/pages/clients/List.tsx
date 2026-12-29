import { Link } from '@tanstack/react-router';
import { Fragment } from 'react';
import { usePhone } from '../../lib/device.ts';
import { answersOf, feltOn, lastDays, shortReach } from '../../lib/needs.ts';
import type { Feedback } from '../../lib/workout.ts';
import { Face } from '../../ui/Face.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Runway } from '../../ui/Runway.tsx';
import type { Row } from './states.ts';

/** Rows under a heading. The heading of a team opens the team. */
export type Section = { id: string; title?: string; onOpen?: () => void; rows: Row[] };
type Props = { sections: Section[]; /** Whose panel is open beside the list. */ shown: { id: string; under: string } | null; onShow: (id: string, under: string) => void; /** Who is ticked, or null when nobody is being ticked. */ ticked: Set<string> | null; onTick: (id: string) => void };

export function List(props: Props) {
  return usePhone() ? <Lines {...props} /> : <Table {...props} />;
}

const Title = ({ title, rows, onOpen, still }: Section & { still: boolean }) => (
  <span className="between list-title">
    <b>{title}</b>
    {onOpen && !still && <button type="button" className="see small" onClick={onOpen}>{rows.length ? 'Change' : 'Add people'}<span className="hide"> {rows.length ? title : `to ${title}`}</span></button>}
  </span>
);
/** Why someone needs the coach, in words with a mark in front. */
const How = ({ tint, text }: Row['state']) => <>{tint && <i className={`why ${tint}`} aria-hidden="true" />}{text}</>;
const Box = () => <span className="check" aria-hidden="true"><Icon name="check" size={16} /></span>;

function Table({ sections, shown, onShow, ticked, onTick }: Props) {
  return (
    <table className="client-table">
      <thead><tr><th>Client</th><th>This week</th><th>Plan reaches</th><th>Done</th><th>Felt, 7 days</th></tr></thead>
      {sections.map((s) => <tbody key={s.id}>
        {s.title && <tr className="titled"><th colSpan={5} scope="rowgroup"><Title {...s} still={ticked !== null} /></th></tr>}
        {s.title && !s.rows.length && <tr className="titled"><td colSpan={5} className="muted">Nobody yet</td></tr>}
        {s.rows.map((r) => {
          const face = <><Face name={r.name} /><b>{r.name}</b></>;
          return (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the name is a button
            <tr key={r.user_id} aria-current={!ticked && shown?.id === r.user_id && shown.under === s.id ? 'true' : undefined} onClick={() => (ticked ? onTick(r.user_id) : onShow(r.user_id, s.id))}>
              <td>{ticked ? <button type="button" className="who-cell" role="checkbox" aria-checked={ticked.has(r.user_id)}><Box />{face}</button> : <button type="button" className="who-cell">{face}</button>}</td>
              <td className={r.state.needs ? '' : 'muted'}><How {...r.state} /></td>
              <td><Runway {...r.state.runway} /></td>
              <td>{r.state.planned ? `${r.state.done} of ${r.state.planned}` : <span className="muted" role="img" aria-label="Nothing planned">–</span>}</td>
              <td><SevenDays felt={r.felt} /></td>
            </tr>
          );
        })}
      </tbody>)}
    </table>
  );
}

function Lines({ sections, ticked, onTick }: Props) {
  return sections.map((s) => (
    <Fragment key={s.id}>
    {s.title && <Title {...s} still={ticked !== null} />}
    {s.title && !s.rows.length && <p className="muted">Nobody yet</p>}
    <ul className="rows client-lines" aria-label={s.title}>
      {s.rows.map((r) => {
        const inside = (
          <>
            <Face name={r.name} />
            <span><b>{r.name}</b> <span className={`detail ${r.state.needs ? '' : 'muted'}`}><How {...r.state} /></span></span>{' '}
            <span className="goes">
              <span className="hide">{r.state.runway.words}, </span>
              <span aria-hidden="true"><Runway state={r.state.runway.state} words={shortReach(r.state.runway.words)} /></span>
              {r.state.planned > 0 && <span className="muted detail"><span className="hide">done </span>{r.state.done} of {r.state.planned} {r.state.planned === 1 ? 'day' : 'days'}</span>}
            </span>
          </>
        );
        return (
          <li key={r.user_id}>
            {ticked
              ? <button type="button" className="row" role="checkbox" aria-checked={ticked.has(r.user_id)} onClick={() => onTick(r.user_id)}>{inside}<Box /></button>
              : <Link to="/clients/$id" params={{ id: r.user_id }} className="row">{inside}</Link>}
          </li>
        );
      })}
    </ul>
    </Fragment>
  ));
}

/** Seven bars, today last. A day nobody said anything about is only a line. */
export function SevenDays({ felt }: { felt: Feedback[] }) {
  const words = answersOf(felt);
  return (
    <span className="seven" role="img" aria-label={words} title={words}>
      {lastDays().map((d) => <i key={d} style={{ height: `${((feltOn(felt, d)?.feel ?? 0) / 5) * 100}%` }} />)}
    </span>
  );
}
