import { weekday } from '../../lib/days.ts';
import { numberOf } from '../../lib/programs.ts';

/** Where the week belongs: the plan of `who`, or a program, whose days have numbers instead of dates. */
export type Place = { /** The person or team in the address, kept when a card is opened. */ who: string | undefined; /** The id of the program that is open. */ program?: string };

export const dayName = ({ program }: Pick<Place, 'program'>, day: string) => (program ? `Day ${numberOf(day)}` : weekday(day));
/** The page of one day, at one of its sections. */
export const toDay = ({ who, program }: Place, day: string, part?: string) =>
  program ? ({ to: '/programs/$id/day', params: { id: program }, search: { day: numberOf(day), part } } as const) : ({ to: '/day', search: { day, who, part } } as const);
