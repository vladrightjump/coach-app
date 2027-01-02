import type { Unit } from './units.ts';
import type { Score } from './workout.ts';

export type Role = 'coach' | 'client';
export type Settings = { unit: Unit; hidden: boolean; remind: boolean; cheer_notes: boolean; message_notes: boolean; /** A team chat has something new. */ team_notes: boolean; time_zone: string; /** The score a coach starts new sections with. Null for the one of how it runs. */ usual_team: Score | null; usual_person: Score | null };
/** The colors a coach can give the icon of the group. */
export type Color = 'yellow' | 'blue' | 'peach' | 'green' | 'purple' | 'pink';

export type Me = {
  userId: string;
  workspaceId: string;
  workspace: string;
  role: Role;
  name: string;
  /** The name of the coach, for labels such as "For Ana". */
  coach: string;
  /** Everyone who coaches here, the one who is there longest first. */
  coaches: { id: string; name: string }[];
  /** The first coach of the group, whom nobody can remove. */
  firstCoach: string | null;
  /** The group's own icon on the phones of its people, or null while it has the one of the app. */
  look: { color: Color; icon: string } | null;
  settings: Settings;
  /** False until a client answered or skipped the questions after joining. */
  asked: boolean;
};

/** Core is stored as `easy`, its first name, so plans and exercises written before the cooldown split stay as they are. */
export const KINDS = [
  { id: 'warm_up', name: 'Warm-up' },
  { id: 'strength', name: 'Strength' },
  { id: 'engine', name: 'Engine' },
  { id: 'easy', name: 'Core' },
  { id: 'cooldown', name: 'Cooldown' },
] as const;
export type Kind = (typeof KINDS)[number]['id'];
/** A section of a day can also be a test. An exercise can't. */
export const SECTIONS = [...KINDS, { id: 'test', name: 'Test' }] as const;
export type SectionKind = (typeof SECTIONS)[number]['id'];

export const MEASURES = [
  { id: 'weight_reps', name: 'Weight and reps' },
  { id: 'reps', name: 'Reps' },
  { id: 'time', name: 'Time' },
  { id: 'distance_time', name: 'Distance and time' },
] as const;
export type Measure = (typeof MEASURES)[number]['id'];

export type Video = {
  id: string;
  exercise_id: string;
  youtube_id: string;
  title: string;
  start_seconds: number;
  position: number;
  checked_at: string;
  unavailable: boolean;
};
export type Exercise = {
  id: string;
  name: string;
  synonyms: string[];
  kind: Kind;
  measure: Measure;
  equipment: string;
  muscles: string[];
  videos: Video[];
  hasVideo: boolean;
};
export type ExerciseDraft = Pick<Exercise, 'name' | 'synonyms' | 'kind' | 'measure' | 'equipment' | 'muscles'> & { instructions: string };
