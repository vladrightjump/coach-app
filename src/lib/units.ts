/** Weights are always stored in kilograms. People choose what they see. */
export type Unit = 'kg' | 'lb';
const LB = 2.2046226218;
export const toUnit = (kg: number, unit: Unit) => (unit === 'kg' ? Math.round(kg * 100) / 100 : Math.round(kg * LB * 2) / 2);
export const toKg = (value: number, unit: Unit) => (unit === 'kg' ? value : Math.round((value / LB) * 100) / 100);
/** The smallest change you can make with the usual plates. */
export const STEP: Record<Unit, number> = { kg: 2.5, lb: 5 };
export const MOST: Record<Unit, number> = { kg: 1000, lb: 2200 };
export const UNIT_NAMES: Record<Unit, string> = { kg: 'kilograms', lb: 'pounds' };
/** The nearest weight you can build, in kilograms. */
export const toPlates = (kg: number, unit: Unit = 'kg') => toKg(Math.round(toUnit(kg, unit) / STEP[unit]) * STEP[unit], unit);
export const weight = (kg: number, unit: Unit) => `${toUnit(kg, unit)} ${unit}`;
