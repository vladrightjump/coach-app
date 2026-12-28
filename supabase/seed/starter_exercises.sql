-- Fills private.starter_exercises. Run once per Supabase project, after the migrations.
-- Source: https://github.com/yuhonas/free-exercise-db, public domain (Unlicense).
-- Pinned to one commit so that the list can't change under us. Its photos are not used.

create extension if not exists http with schema extensions;

with source as (
  select x from jsonb_array_elements((
    select content::jsonb from extensions.http_get(
      'https://raw.githubusercontent.com/yuhonas/free-exercise-db/a304abf2afcf2d2e89db658431f2a1ae52b5ebf1/dist/exercises.json')
  )) x
), shaped as (
  select
    btrim(x->>'name') as name,
    case
      when x->>'category' = 'stretching' then 'warm_up'
      when x->>'category' in ('cardio', 'plyometrics') then 'engine'
      when x->'primaryMuscles' ? 'abdominals' then 'easy'
      else 'strength'
    end as kind,
    case
      when x->>'category' = 'stretching' then 'time'
      when x->>'category' = 'cardio' then 'distance_time'
      when coalesce(x->>'equipment', 'body only') in ('body only', 'foam roll', 'exercise ball', 'bands') then 'reps'
      else 'weight_reps'
    end as measure,
    coalesce(nullif(nullif(x->>'equipment', 'other'), 'body only'), '') as equipment,
    array(select jsonb_array_elements_text(x->'primaryMuscles')) as muscles,
    array_to_string(array(select jsonb_array_elements_text(x->'instructions')), E'\n') as instructions
  from source
)
insert into private.starter_exercises (name, kind, measure, equipment, muscles, instructions)
select distinct on (lower(name)) name, kind, measure, equipment, muscles, left(instructions, 8000)
from shaped order by lower(name), name
on conflict (name) do nothing;

drop extension http;

-- Names coaches actually say. The first column is the source's name.
update private.starter_exercises s set name = v.new_name, synonyms = v.syn
from (values
  ('Barbell Squat', 'Back Squat', array['barbell squat', 'squat', 'BS', 'genuflexiuni']),
  ('Front Barbell Squat', 'Front Squat', array['front barbell squat', 'FS']),
  ('Bodyweight Squat', 'Air Squat', array['bodyweight squat', 'genuflexiuni libere']),
  ('Barbell Deadlift', 'Deadlift', array['barbell deadlift', 'DL', 'indreptari']),
  ('Romanian Deadlift', 'Romanian Deadlift', array['RDL', 'indreptari romanesti']),
  ('Barbell Bench Press - Medium Grip', 'Bench Press', array['barbell bench press', 'BP', 'impins la piept']),
  ('Barbell Shoulder Press', 'Shoulder Press', array['strict press', 'overhead press', 'OHP']),
  ('Bent Over Barbell Row', 'Bent Over Row', array['barbell row', 'ramat cu bara']),
  ('Pullups', 'Pull-Up', array['pullups', 'tractiuni']),
  ('Pushups', 'Push-Up', array['pushups', 'press-up', 'flotari']),
  ('Sit-Up', 'Sit-Up', array['abdomene']),
  ('Plank', 'Plank', array['front plank', 'plansa']),
  ('Barbell Hip Thrust', 'Hip Thrust', array['barbell hip thrust']),
  ('One-Arm Kettlebell Swings', 'One-Arm Kettlebell Swing', array['KB swing one arm']),
  ('Clean and Jerk', 'Clean and Jerk', array['C&J']),
  ('Front Box Jump', 'Box Jump', array['front box jump', 'sarituri pe cutie']),
  ('Rope Jumping', 'Jump Rope', array['rope jumping', 'single unders', 'coarda']),
  ('Running, Treadmill', 'Treadmill Run', array['running treadmill', 'alergare pe banda']),
  ('Running, Outdoor', 'Run', array['running outdoor', 'alergare']),
  ('Barbell Lunge', 'Barbell Lunge', array['fandari cu bara'])
) as v (old_name, new_name, syn)
where s.name = v.old_name;

-- Cardio in the source list, but people count their reps.
update private.starter_exercises set measure = 'reps' where name in ('Burpees', 'High Knees', 'Jumping Jacks', 'Jump Rope', 'Butt Kicks');

-- HYROX stations and common conditioning work.
insert into private.starter_exercises (name, synonyms, kind, measure, equipment, muscles, instructions) values
  ('SkiErg', array['ski erg', 'ski', 'HYROX 1'], 'engine', 'distance_time', 'machine', array['lats', 'triceps', 'abdominals'], 'Reach tall, then pull the handles down with straight arms and a hinge at the hips.
Let the arms drift back up before the next pull.'),
  ('Sled Push', array['prowler push', 'HYROX 2', 'impins sania'], 'engine', 'distance_time', 'sled', array['quadriceps', 'glutes', 'calves'], 'Lean in with straight or bent arms and keep the hips low.
Take short, steady steps and don''t let the sled stop.'),
  ('Sled Pull', array['rope sled pull', 'HYROX 3', 'tras sania'], 'engine', 'distance_time', 'sled', array['hamstrings', 'lats', 'glutes'], 'Hold the rope with straight arms and sit back to move the sled.
Step back, take in the rope and repeat.'),
  ('Burpee Broad Jump', array['BBJ', 'broad jump burpee', 'HYROX 4'], 'engine', 'distance_time', '', array['quadriceps', 'chest', 'glutes'], 'Chest to the floor, step or jump the feet to the hands, then jump forward.
Land with both feet and place the hands close to the feet.'),
  ('RowErg', array['rower', 'rowing machine', 'rowing stationary', 'indoor row', 'HYROX 5', 'vaslit'], 'engine', 'distance_time', 'machine', array['quadriceps', 'middle back', 'hamstrings'], 'Drive with the legs, swing the body back, then pull to the lower ribs.
Return in the opposite order: arms, body, legs.'),
  ('Farmers Carry', array['farmers walk', 'farmer carry', 'HYROX 6'], 'engine', 'distance_time', 'kettlebells', array['forearms', 'traps', 'abdominals'], 'Stand tall with a weight in each hand.
Walk with quick, short steps and level shoulders.'),
  ('Sandbag Lunge', array['sandbag walking lunge', 'HYROX 7', 'fandari cu sac'], 'engine', 'distance_time', 'sandbag', array['quadriceps', 'glutes'], 'Carry the bag across the shoulders.
Step forward, touch the back knee to the floor and stand up fully before the next step.'),
  ('Wall Ball', array['wall balls', 'WB', 'HYROX 8', 'mingea la perete'], 'engine', 'reps', 'medicine ball', array['quadriceps', 'shoulders', 'glutes'], 'Squat below parallel with the ball at the chest.
Stand up fast, throw to the target and catch it on the way down.'),
  ('Kettlebell Swing', array['KB swing', 'russian swing', 'american swing'], 'engine', 'weight_reps', 'kettlebells', array['glutes', 'hamstrings'], 'Hinge at the hips and snap them forward to float the bell.
The arms guide it and the back stays flat.'),
  ('Thruster', array['barbell thruster', 'squat to press'], 'engine', 'weight_reps', 'barbell', array['quadriceps', 'shoulders'], 'Front squat below parallel, then use the drive to press overhead in one movement.'),
  ('Double Under', array['double unders', 'DU'], 'engine', 'reps', 'jump rope', array['calves'], 'Pass the rope under the feet twice in each jump, turning it from the wrists.'),
  ('BikeErg', array['bike erg', 'stationary bike', 'bicicleta'], 'engine', 'distance_time', 'machine', array['quadriceps'], 'Keep a steady cadence and relaxed shoulders.'),
  ('Assault Bike', array['air bike', 'echo bike', 'fan bike'], 'engine', 'distance_time', 'machine', array['quadriceps', 'shoulders'], 'Push and pull with the arms while driving with the legs.'),
  ('Box Step-Over', array['box step overs', 'step over'], 'engine', 'reps', 'box', array['quadriceps', 'glutes'], 'Step up with the whole foot on the box, cross and step down with control.'),
  ('Devil Press', array['devils press', 'DB devil press'], 'engine', 'weight_reps', 'dumbbell', array['glutes', 'shoulders', 'chest'], 'Burpee over two dumbbells, then swing them overhead in one movement.'),
  ('Toes to Bar', array['TTB', 'T2B'], 'easy', 'reps', 'pull-up bar', array['abdominals', 'lats'], 'Hang from the bar and bring both feet up to touch it, then lower with control.'),
  ('Stationary Lunge', array['alternating lunge'], 'strength', 'reps', '', array['quadriceps', 'glutes'], 'Stand tall with your feet hip width apart.
Step forward and lower until the back knee touches the floor.
Push back to where you started and change legs.'),
  ('Hand-Release Push-Up', array['HRPU'], 'strength', 'reps', '', array['chest', 'triceps'], 'Lower until your chest is on the floor.
Lift both hands off the floor for a moment.
Put them back and push up to straight arms.'),
  ('Easy Run', array['jog', 'zone 2 run', 'alergare usoara'], 'cooldown', 'distance_time', '', array['quadriceps', 'calves'], 'Run slowly enough to talk in full sentences.')
on conflict (name) do update set synonyms = excluded.synonyms, kind = excluded.kind, measure = excluded.measure,
  equipment = excluded.equipment, muscles = excluded.muscles, instructions = excluded.instructions;

-- The same machine or movement under the source's name.
delete from private.starter_exercises where name in ('Rowing, Stationary', 'Farmer''s Walk', 'Fan Bike', 'Bicycling, Stationary');

select count(*) as starter_exercises from private.starter_exercises;
