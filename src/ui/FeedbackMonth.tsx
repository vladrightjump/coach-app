import { useState } from 'react';
import { addDays, dayMonth, monday, shortWeekday, today, weekday, weekOf } from '../lib/days.ts';
import { feltOn, feltWords } from '../lib/needs.ts';
import type { Feedback } from '../lib/workout.ts';

/** The first day that `FeedbackMonth` shows. */
export const monthStart = (now = today()) => addDays(monday(now), -21);

/** Four weeks of how training felt, one square a day. A tap says it in words. With `team`, the number of people in it, every day is their average. */
export function FeedbackMonth({ rows, team }: { rows: Feedback[]; team?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const now = today();
  const days = Array.from({ length: 28 }, (_, i) => addDays(monthStart(now), i)).map((day) => ({ day, felt: feltOn(rows, day) }));
  const hurt = days.filter((d) => d.felt?.pain.length).length;
  const shown = days.find((d) => d.day === open)?.felt;
  if (!days.some((d) => d.felt)) return <p className="muted">Nothing said about the last 4 weeks.</p>;
  return (
    <div className="felt-month">
      <div className="felt-days" role="group" aria-label="How each day felt">
        {weekOf(now).map((d) => <small key={d} aria-hidden="true">{shortWeekday(d)[0]}</small>)}
        {days.map(({ day, felt }) => (felt
          ? <button key={day} type="button" data-feel={Math.round(felt.feel)} data-pain={felt.pain.length > 0} aria-pressed={open === day} aria-label={`${weekday(day)} ${dayMonth(day)}: ${feltWords(felt, team)}`} onClick={() => setOpen(open === day ? null : day)} />
          : <i key={day} data-ahead={day > now} />))}
      </div>
      <p className="detail" aria-live="polite">
        {open && shown
          ? <><b>{weekday(open)} {dayMonth(open)}</b><br />{feltWords(shown, team)}{!team && shown.note && <><br />“{shown.note}”</>}</>
          : <span className="muted">The stronger the color, the harder it felt.{hurt > 0 && ` A dot is a day with pain, ${hurt} in 4 weeks.`}</span>}
      </p>
    </div>
  );
}
