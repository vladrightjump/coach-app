-- "Easy and core" becomes two kinds. Core keeps the stored name `easy`, so nothing written before has to change, and cooldown is new.

alter table public.exercises drop constraint exercises_kind_check,
  add constraint exercises_kind_check check (kind in ('warm_up', 'strength', 'engine', 'easy', 'cooldown'));
alter table public.workout_parts drop constraint workout_parts_kind_check,
  add constraint workout_parts_kind_check check (kind in ('warm_up', 'strength', 'engine', 'easy', 'cooldown'));

-- Sections nobody named were saved with the name of their kind.
update public.workout_parts set name = 'Core' where kind = 'easy' and name = 'Easy and core';

update private.starter_exercises set kind = 'cooldown' where name = 'Easy Run' and kind = 'easy';
update public.exercises set kind = 'cooldown' where name = 'Easy Run' and kind = 'easy';
