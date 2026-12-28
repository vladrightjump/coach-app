import { Link } from '@tanstack/react-router';
import { usePhone } from '../../lib/device.ts';
import { answersOf, feltOn, lastDays, shortReach } from '../../lib/needs.ts';
import type { Feedback } from '../../lib/workout.ts';
import { Face } from '../../ui/Face.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Runway } from '../../ui/Runway.tsx';
import type { Row } from './states.ts';

type Props = { rows: Row[]; /** Whose panel is open beside the list. */ shown: string | undefined; onShow: (id: string) => void; /** Who is ticked, or null when nobody is being ticked. */ ticked: Set<string> | null; onTick: (id: string) => void };

export function List(props: Props) {
  return usePhone() ? <Lines {...props} /> : <Table {...props} />;
}

const Box = () => <span className="check" aria-hidden="true"><Icon name="check" size={16} /></span>;

function Table({ rows, shown, onShow, ticked, onTick }: Props) {
  return (
    <table className="client-table">
      <thead><tr><th>Client</th><th>This week</th><th>Plan reaches</th><th>Done</th><th>Felt, 7 days</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const face = <><Face name={r.name} className={r.state.tint ?? 'plain-face'} /><b>{r.name}</b></>;
          return (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the name is a button
            <tr key={r.user_id} aria-current={!ticked && shown === r.user_id ? 'true' : undefined} onClick={() => (ticked ? onTick : onShow)(r.user_id)}>
              <td>{ticked ? <button type="button" className="who-cell" role="checkbox" aria-checked={ticked.has(r.user_id)}><Box />{face}</button> : <button type="button" className="who-cell">{face}</button>}</td>
              <td className={r.state.needs ? '' : 'muted'}>{r.state.text}</td>
              <td><Runway {...r.state.runway} /></td>
              <td>{r.state.planned ? `${r.state.done} of ${r.state.planned}` : <span className="muted" role="img" aria-label="Nothing planned">–</span>}</td>
              <td><SevenDays felt={r.felt} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Lines({ rows, ticked, onTick }: Props) {
  return (
    <ul className="rows client-lines">
      {rows.map((r) => {
        const inside = (
          <>
            <Face name={r.name} className={r.state.tint ?? 'plain-face'} />
            <span><b>{r.name}</b> <span className={`detail ${r.state.needs ? '' : 'muted'}`}>{r.state.text}</span></span>{' '}
            <span className="goes">
              <span className="hide">{r.state.runway.words}, </span>
              <span aria-hidden="true"><Runway state={r.state.runway.state} words={shortReach(r.state.runway.words)} /></span>
              {r.state.planned > 0 && <span className="muted detail"><span className="hide">done </span>{r.state.done} of {r.state.planned}</span>}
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
  );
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
