-- A section can be a test. Its exercises are only results to compare with last time, so exercises have no such kind.
alter table public.workout_parts drop constraint workout_parts_kind_check,
  add constraint workout_parts_kind_check check (kind in ('warm_up', 'strength', 'engine', 'easy', 'cooldown', 'test'));

-- What was tested, such as "time|2000 m||", and the result in kilograms, reps, seconds, meters or calories.
alter table public.set_logs
  add column test text check (char_length(test) between 1 and 80),
  add column value numeric(9, 2) check (value > 0),
  add constraint set_logs_test_value check ((test is null) = (value is null));

-- Two movements of the HYROX fitness test, for libraries made from the starter list before it had them.
with extra (name, synonyms, equipment, muscles, instructions) as (values
  ('Stationary Lunge', '{Alternating Lunge}'::text[], '', '{quadriceps,glutes}'::text[], E'Stand tall with your feet hip width apart.\nStep forward and lower until the back knee touches the floor.\nPush back to where you started and change legs.'),
  ('Hand-Release Push-Up', '{HRPU}'::text[], '', '{chest,triceps}'::text[], E'Lower until your chest is on the floor.\nLift both hands off the floor for a moment.\nPut them back and push up to straight arms.')
), starter as (
  insert into private.starter_exercises (name, synonyms, kind, measure, equipment, muscles, instructions)
  select name, synonyms, 'strength', 'reps', equipment, muscles, instructions from extra
  where exists (select 1 from private.starter_exercises) and not exists (select 1 from private.starter_exercises s where lower(s.name) = lower(extra.name))
)
insert into public.exercises (workspace_id, name, synonyms, kind, measure, equipment, muscles, instructions)
select w.id, x.name, x.synonyms, 'strength', 'reps', x.equipment, x.muscles, x.instructions
from public.workspaces w cross join extra x
where not exists (select 1 from public.exercises e where e.workspace_id = w.id and lower(e.name) = lower(x.name) and e.archived_at is null);
