---
title: Strivee's Training Features in Coach App - Plan
type: feat
date: 2026-12-28
deepened: 2026-12-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Strivee's Training Features in Coach App - Plan

## Goal Capsule

- **Objective:** A coach can do in Coach App everything they would open Strivee for to train people: write and reuse plans faster, see results next to the plan, track every kind of record, run programs, and talk to a whole team.
- **Authority:** Requirements decide what the app does. Key Technical Decisions decide how. A unit overrides neither.
- **Execution profile:** Five pull requests, one per stage, in order. Vlad tests each stage with `npm run practice` and says yes before it reaches `main`, because every push to `main` is live.
- **Stop conditions:** Stop a stage and ask when a database change would alter or hide results already logged, or when a rule would show one client's private data to another.
- **Starts after:** The work on `everything` is live, with migrations `20261228130000_cooldown.sql`, `20261228140000_formats.sql` and `20261228150000_tests.sql` applied in that order.

---

## Product Contract

### Summary

Coach App gets Strivee's training features in five stages: writing, results, records and scores, programs, then team and media. Exercises stay separate cards with a result for each one, where Strivee keeps them as plain text. Everything about selling stays out.

### Problem Frame

Vlad studied Strivee, FITR and Hevy Coach and wants what Strivee does in their own app. Coach App already logs training in more detail than Strivee. It is slower for the coach: nothing can be saved for later, one exercise has one weight for all its sets, results live on other pages than the plan, and only one rep max and known tests are tracked.

### Key Decisions

- KD1. **All of Strivee's training features are in this plan.** (session-settled: user-directed — chosen over a short list of borrowed ideas: Vlad asked for all the functionality.) Governs R1–R37.
- KD2. **Selling stays out.** (session-settled: user-directed — chosen over payments in the app: the app is for Vlad, friends and a few known clients.) Storefront, coupons, packs, sales reports, media kit and waivers only serve selling, so they stay out with it.
- KD3. **Exercises stay cards with sets, reps and weight visible at once.** (session-settled: user-directed — chosen over a tap to open each exercise: Vlad tried that version and rejected it.) Governs R1, R2.
- KD4. **Each stage is tested by Vlad before it goes live.** (session-settled: user-directed — chosen over direct release: Vlad wants to test locally before every deploy.)
- KD5. **A result comment is a message in the client's existing talk.** One place to answer, instead of a second inbox. Governs R8.
- KD6. **A version belongs to a section, not to a whole program.** Strivee keeps a full second calendar per variant. Usually only one or two sections differ, so the coach writes only those. Governs R23.
- KD7. **A started program is a copy.** Changing the program later changes nothing for people already in it. Governs R20.

### Requirements

**Stage 1: write plans faster**

- R1. Each set of an exercise can have its own reps and load. The usual "5 × 5 at 80%" stays one line until the coach opens it into sets.
- R2. A load can be % of best, kg or lb, RPE (effort from 1 to 10), RIR (reps left in the tank), % of body weight, or nothing. A set can be marked as a warm-up set.
- R3. A section, a day or a week can be saved as a template under a name, and added to any date, person or team. It can have a type (warm-up, workout, cool-down) and tags, and the list filters by both.
- R4. Several sections or days can be ticked, then copied, moved, deleted, or sent to other dates, people and teams. One Undo takes it back. What was copied stays ready to paste on any day and in anyone's plan, until the coach clears it.
- R5. The plan has a month view beside the week view. A whole week can be ticked, copied or saved as a template from there.
- R6. A section can have a target effort from 1 to 10. Effort × minutes gives its load, and the plan shows the load of each day and week.
- R35. The coach can fold the plan to section names, and sees small marks on a section that has a score, a load or tips.

**Stage 2: see how it went**

- R7. The plan shows what people did: finished or not on each section, and their results beside the day. The coach can turn the results off.
- R8. The coach can comment on a result and the client can answer. Both get a notice, if they have notices on.
- R9. The client list shows how far ahead each person's plan goes: green when something is planned after tomorrow, orange when the last workout is tomorrow, red when nothing is planned after today.
- R10. The client list shows feedback of the last 7 days, and a client's page shows a month of it. A team has the same month with the average of each day.
- R11. The coach can choose when a plan becomes visible: at once, a number of days ahead at a set hour, or the whole week on a weekday and hour. A day can be shown earlier by hand.

- R32. On a laptop, a client can see their whole week in seven columns, with their own weights in it. Tapping a section opens it to log.
- R33. A person's profile has a goal with a date, equipment they have, days they can train with morning or afternoon, and what hurts. They can change it any time. The coach sees it beside the plan while writing. Equipment is kept per place, such as home, gym and travel, and the coach can keep several private notes with titles.
- R36. The coach can put labels on people, such as "Weight loss", filter the client list by them, and send a plan to everyone with a label.
- R37. The coach can set by hand the day a person's next plan is due. The colors of R9 then follow that day.

**Stage 3: records and scores**

- R12. Records cover more than one rep max: rep maxes, times over a distance, most reps, distance, calories and holds. Each keeps its history.
- R13. A client's record shows a progress line, a table of percentages, and which plates go on the bar for each.
- R14. A load, a time or a number of reps can be a percentage of any record, so "2000 m row at 80%" shows a time and a pace.
- R15. A section can be scored by time, rounds and reps, weight, reps, calories, meters, centimeters, watts, strokes or turns per minute, heart rate, a tick, words, or a 1 to 5 face. The coach can choose the usual score for new sections, one for teams and one for one-to-one plans.
- R16. A section can ask for up to four more results beside the main one. Only the main one is ranked.
- R17. Someone who runs out of time in a workout with a time cap logs the rounds and reps they reached, and ranks after everyone who finished.
- R18. The group page ranks every countable score. The coach chooses whether more or less is better, with the usual choice filled in.
- R19. A coach can save any scored section as their own benchmark, add it again later, and see each person's results over time. Benchmarks can have tags.

**Stage 4: programs**

- R20. A program of a fixed length is written as Day 1, Day 2 and so on. The coach gives it to a person, and it starts on the day either of them picks. It says for which level it is, how many days a week and how many minutes a day. An old program can be archived.
- R21. A person's program shows which day they are on. The coach can stop it, which removes only days not done yet.
- R22. The coach can write a plan for someone invited who hasn't joined. It is waiting for them when they join.
- R23. A section can have up to three versions, such as Beginner and Intermediate, each with a short line on who it is for. The client picks one, and the app offers the same choice next time.
- R24. One section can go to several teams at once, with one ranking for all of them. Editing it changes it for every team.

- R34. The coach can name training phases for a person or a team, such as "Build, 4 weeks". The phase shows above the weeks it covers, with the weeks left until the goal date. A phase can give each weekday a focus, such as "strength" on Monday, shown at the top of that day.

**Stage 5: team and media**

- R25. Each team can have a group chat, off until the coach turns it on.
- R26. The coach can send one message to several people. Each gets it in their own talk.
- R27. The coach has a library of pictures, videos and links, and can add them to a section. A section can be only media.
- R28. A section has coaching tips, shown to the client apart from the workout. Notes and tips can have bold, italic, links and a dividing line.
- R29. A client can add a picture or a short video to a result.
- R30. A week can be printed or saved as a PDF.
- R31. A coach can invite another coach, who can do everything except remove the first one. A new coach sees a short list of first steps.

### Acceptance Examples

- AE1. **Covers R1, R2.** Given a back squat best of 100 kg, when the coach writes 5 at 60%, 3 at 75% and 1 at RPE 8, then the client sees 60 kg, 75 kg and "RPE 8", and each set logs its own weight.
- AE2. **Covers R9.** Given today is Monday and the last planned workout is Tuesday, when the coach opens Clients, then that person is orange. On Tuesday with nothing added, red.
- AE3. **Covers R11.** Given a team's week becomes visible on Sunday at 18:00, when a client looks on Sunday at 17:59, then next week isn't there, not even through a direct request to the database. At 18:00 it is.
- AE4. **Covers R14.** Given a 2000 m row record of 7:00, when the plan says 2000 m at 80%, then the client sees 8:45, which is 2:11 per 500 m.
- AE5. **Covers R17, R18.** Given a 12 minute cap, when Ana finishes in 11:40, Ion in 10:58 and Dan is stopped at 3 rounds + 10, then the order is Ion, Ana, Dan.
- AE6. **Covers R20, R21.** Given a 28 day program started on 4 January, when the coach stops it on Day 10 and only Days 1 to 9 were done, then Days 1 to 9 and their results stay and Days 10 to 28 go.
- AE7. **Covers R24.** Given one section for teams A and B, when someone is in both, then they see it once.

### Scope Boundaries

**Already in Coach App, so not planned again:** warm-up to test sections, For time, AMRAP, EMOM and Tabata, ready-made HYROX and CrossFit workouts, drag and drop, client preview, exercise videos, levels, cheers, hiding results, one-to-one messages, daily feedback with pain, private notes, kg and lb, reminders. Strivee's "auto-generate media" is covered too, since each exercise already brings its video.

**Deferred for later**

- Fit Level. Strivee asks for at least 5 records but doesn't publish how it calculates the level.
- A client doing a past workout again on a day of their choice. It needs plans written by clients.
- Emails to clients. Messages and notices cover the same need.
- A list of past notices inside the app.
- Feet, inches and colors chosen by hand for sections.
- Other languages for the app. Strivee has five.

**Outside this product's identity:** everything in KD2, and gym management such as bookings and memberships.

### Sources

- Strivee's coach side, seen in a trial account: [study](https://claude.ai/artifact/9sVbkMn1sSinPwjwwgu8LT). FITR: [study](https://claude.ai/artifact/S5HstWay4XZLaHfs89XdwY). Hevy Coach and the comparison: [study](https://claude.ai/artifact/9ZTC2mnxgT4bR8VzW5Aucb).
- Strivee's client website, seen on 2026-12-28 with a connected 1:1 client: a week in seven columns with the same colored blocks the coach writes, Today and arrows, and a block with tips opens in a window. It is only for reading: no results, notes or messages there, and a percent stays a percent.
- Strivee's phone app was not seen in use. What clients can do there comes from its help pages: [records](https://intercom.help/strivee-faq/en/articles/7182371-log-a-pr), [barbell](https://intercom.help/strivee-faq/en/articles/7182375-prepare-my-barbell-easily), [video with a result](https://intercom.help/strivee-faq/en/articles/9065121-send-a-video-to-my-coach-along-with-my-results-1-1-programs), [score types](https://intercom.help/strivee-faq/en/articles/7182382-choose-the-right-type-of-scoring), [variants](https://intercom.help/strivee-faq/en/articles/17781919-use-program-variants), [challenges](https://intercom.help/strivee-faq/en/articles/12257642-add-a-challenge-system-to-a-block), [own benchmarks](https://intercom.help/strivee-faq/en/articles/8374610-set-your-own-benchmarks), [Fit Level](https://intercom.help/strivee-faq/en/articles/7182378-calculate-my-fit-level).
- Upload limits: [Supabase](https://supabase.com/docs/guides/storage/uploads/file-limits).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Sets live inside the exercise, as an optional list.** `Item` gets `plan`, a list of up to 12 sets with `reps`, `by`, `load` and `warm`. Without it, `sets`, `reps`, `pct` and `kg` mean what they mean today, so no plan has to be converted. One function, `setsOf(item)`, turns both into sets, and every screen reads through it. `sets` and `reps` are still filled in, so a phone with the old version open shows something sensible.
- KTD2. **A template and a program are the same table.** `templates` holds `kind` (section, day, week, program, benchmark), `name`, `length` and `parts`, a list of sections with a day offset in place of a date. Adding one always copies it with new ids.
- KTD3. **Every bulk change goes through `save_day`.** It already saves all or nothing, accepts sections of several days, and can be repeated safely. `copyWeek` moves onto it too.
- KTD4. **The database hides a plan that isn't visible yet.** `workout_parts.visible_from` is filled by a trigger from the rule in `publish_rules`, and the read policy checks it. Hiding only in the app would leave the plan readable. `due_reminders` and the ranking functions skip the policy, so they check it themselves.
- KTD5. **A comment is a row in `messages` with `part_id`.** Unread marks, notices, sending without a signal and "needs an answer" then work without new code.
- KTD6. **Records get their own history table, and `best_lifts` stays.** `records` uses the key `keyOf` in `src/lib/test.ts` already gives tests. A trigger adds a record when a one rep max changes and when a test is logged, so phones with the old version keep working. A higher test result still becomes the best by itself. (session-settled: user-directed — chosen over asking each time: decided on 28 December.)
- KTD7. **A percentage of a time is a percentage of speed.** 80% of a 7:00 row is 7:00 ÷ 0.8 = 8:45. Reps round down, never below 1.
- KTD8. **The main score keeps its columns, the others go in one list.** `part_logs` gets `value`, `words`, `capped` and `more`. Time, rounds and reps stay where they are.
- KTD9. **A new `ranking` function replaces `group_results` in two steps.** The old one stays until the next stage is live, because phones may run the old version for a while.
- KTD10. **Starting a program writes ordinary sections for that person.** Each gets `start_id`, so the app can count days and stop the program. Logging, reminders and results need nothing new.
- KTD11. **Several teams means one section with `also_teams`.** One row gives one ranking and one edit. Copies in each team would drift apart.
- KTD12. **Files go in a private Supabase bucket with links that expire.** Pictures are made smaller on the phone first. Videos are limited to 50 MB, the most a free Supabase project accepts. Longer videos stay YouTube links.

### How the data fits together

```mermaid
flowchart TB
  T[templates: section, day, week, program, benchmark] -->|copied by save_day| P[workout_parts]
  T -->|start_program| S[program_starts] --> P
  R[publish_rules] -->|visible_from| P
  P --> L[part_logs and set_logs]
  L -->|trigger| H[records]
  H -->|% of a record| P
  L --> K[ranking]
  L --> M[messages with part_id]
  F[media] --> P
  F --> M
```

### Life of a program for one person

```mermaid
stateDiagram-v2
  [*] --> Given: coach gives it
  Given --> Running: start day picked
  Given --> [*]: coach takes it back
  Running --> Finished: last day passed
  Running --> Stopped: coach stops it, days not done are removed
```

### Rules for every stage

- Each stage has one migration, numbered after `20261228150000`, that only adds things. It is applied before `main`, and the live app must keep working between the two.
- `save_day` is replaced once per stage, by the unit that adds columns. New columns also need their own grants, because this database grants column by column.
- Every new table gets access tests: owner, coach, teammate, stranger, and someone who left.
- Results logged without a signal go through `src/lib/outbox.ts`.
- `tests/practice/plugin.ts` and `tests/e2e/server.ts` stand in for the database, so each unit teaches them its new tables. Otherwise Vlad can't try the stage.
- New screens use the existing parts in `src/ui` and `src/tokens.css`.

### Assumptions

- The coach's time zone, already in `settings`, decides what "Sunday at 18:00" means for all their clients.
- Load counts planned sections only. Strivee does the same.
- Body weight is asked for only when a plan uses it. Only that person and their coaches can see it.
- A client starts a program on today or a later day, not in the past.

---

## Implementation Units

| Unit | Title | Stage | Depends on |
|---|---|---|---|
| U1 | A load for each set | 1 | - |
| U2 | Templates | 1 | U1 |
| U3 | Tick several, then copy, move, delete or send | 1 | U2 |
| U4 | Month view, effort and load | 1 | U1 |
| U5 | Results beside the plan | 2 | U4 |
| U6 | Comments on a result | 2 | U5 |
| U7 | Plans running out and feedback over time | 2 | - |
| U8 | Choose when a plan is visible | 2 | - |
| U9 | Records with history | 3 | U1 |
| U10 | Percent of any record | 3 | U9 |
| U11 | More scores | 3 | U5 |
| U12 | Rankings and own benchmarks | 3 | U2, U11 |
| U13 | Programs by day number | 4 | U2, U8 |
| U14 | A plan before someone joins | 4 | U13 |
| U15 | Versions of a section | 4 | U12 |
| U16 | One section for several teams | 4 | U8, U12 |
| U17 | Team chat and one message to many | 5 | U6 |
| U18 | Media library, tips and text styles | 5 | - |
| U19 | Pictures and videos with a result | 5 | U6, U18 |
| U20 | Print a week, more coaches, first steps | 5 | - |
| U21 | The whole week for a client on a laptop | 2 | U1 |
| U22 | Profile beside the plan | 2 | - |
| U23 | Training phases | 4 | U4, U22 |
| U24 | Labels and a due day | 2 | U7 |

### PR1: Write plans faster

`Waits on:` the work on `everything` being live, needed before this can start.

### U1. A load for each set

- **Goal:** Write and log sets that differ from each other.
- **Requirements:** R1, R2, AE1, KD3, KTD1.
- **Files:** `supabase/migrations/<stage 1>.sql`, `src/lib/workout.ts`, `src/lib/training.ts`, `src/pages/Section.tsx`, `src/pages/Session.tsx`, `src/pages/Today.tsx`, `src/pages/Day.tsx`, `src/pages/Plan.tsx`, `src/pages/Results.tsx`, `src/pages/Client.tsx`, `src/pages/Questions.tsx`, `src/ui/ExerciseSearch.tsx`, `tests/workouts.test.ts`, `tests/training.test.ts`, `tests/e2e/training.e2e.ts`.
- **Approach:**
  1. Add `setsOf` and move `target`, `prescription`, `isLogged` and the planned weight onto it.
  2. The card keeps its one line. "Each set" opens rows with reps, load and a warm-up mark; "All the same" closes them.
  3. Teach the typed line `5@60% 3@75% 1@RPE8`.
  4. Add `body_kg` to `intake`, and raise the size limit on `items`, because 30 exercises with 12 sets don't fit in it.
  5. Warm-up sets don't count as off the plan in `stateOf`.
- **Execution note:** Cover today's results of `target` and `prescription` with tests before changing them.
- **Test scenarios:**
  - Covers AE1. Three sets with different loads show and log their own weights.
  - An exercise saved before this change reads and logs exactly as before.
  - An RPE set asks for a weight, starts from last time's, and has no planned weight.
  - % of body weight without a known weight asks for it once, then shows kg.
  - Removing the third of four sets keeps sets one and two as logged.
  - A teammate can't read someone's body weight.
- **Verification:** The coach writes a warm-up ramp and a top set in one card, and the client logs it without a signal.

### U2. Templates

- **Goal:** Save good work once and use it again.
- **Requirements:** R3, KTD2, KTD3.
- **Files:** `supabase/migrations/<stage 1>.sql`, `src/lib/templates.ts`, `src/pages/TemplatesSheet.tsx`, `src/pages/ReadySheet.tsx`, `src/pages/Section.tsx`, `src/pages/Day.tsx`, `src/pages/Plan.tsx`, `tests/templates.test.ts`, `tests/practice/plugin.ts`, `tests/e2e/server.ts`.
- **Approach:** Save from the menu of a section, a day or the week. "Add from templates" sits beside the ready-made workouts, with search by name. Adding a week asks for a person or team and a first day. Deleting a template hides it. Type and tags are asked for when saving and can stay empty.
- **Patterns to follow:** `ReadySheet.tsx` for the list, `copyWeek` for new ids.
- **Test scenarios:**
  - A week with sections on Monday and Thursday added on 5 January lands on 5 and 8 January.
  - Changing a template later leaves plans made from it alone.
  - A template with an exercise since deleted from the library still opens and says so.
  - A client can't read or write templates.
  - Filtering by "Warm-up" and a tag shows only templates with both.
- **Verification:** A saved week can be given to another team in one go, and undone in one tap.

### U3. Tick several, then copy, move, delete or send

- **Goal:** Plan for several people without repeating work.
- **Requirements:** R4, KTD3.
- **Files:** `src/pages/Plan.tsx`, `src/pages/SendSheet.tsx`, `src/lib/training.ts`, `src/app.css`, `tests/training.test.ts`, `tests/e2e/training.e2e.ts`.
- **Approach:** Ticking a section or a day header opens a bar with Copy, Move, Delete and Send to. On a phone, holding a section starts it. "Send to" picks people and teams, and a first day. Moving is refused for sections someone has logged, and the bar says which. After Copy, each day in the plan gets a Paste button, also after changing week or person. The copy lives in memory only and goes when the app closes.
- **Test scenarios:**
  - Four sections from two days sent to two people make eight sections with the same gaps between days.
  - Undo takes away all copies at once.
  - Two days copied from Ana and pasted on Ion's Thursday land on Thursday and Friday.
  - Moving a day with a logged section leaves everything where it was and explains why.
  - The connection drops while sending and the coach tries again: nothing is there twice.
- **Verification:** All of it works with the keyboard and on a phone.

### U4. Month view, effort and load

- **Goal:** See a month at once, and how heavy each week is.
- **Requirements:** R5, R6.
- **Files:** `supabase/migrations/<stage 1>.sql`, `src/pages/Plan.tsx`, `src/pages/Month.tsx`, `src/pages/Section.tsx`, `src/lib/load.ts`, `src/lib/training.ts`, `tests/load.test.ts`.
- **Approach:** A Week / Month choice, kept in the address. The month shows section names in their colors, and a tap opens the day. Effort sits beside minutes in the section settings. The week shows seven bars and a total compared with the week before. "Short" folds sections to their names, and the choice is remembered on that device. A week row in the month has the same tick box as a day.
- **Test scenarios:**
  - Effort 8 for 20 minutes adds 160 to that day.
  - A section with only one of the two adds nothing and isn't shown as zero.
  - The month of February 2027 starts on a Monday and shows four full weeks.
  - An EMOM without minutes of its own uses the length of its format.
- **Verification:** The month opens quickly with 200 sections in it.

### PR2: See how it went

`Waits on:` PR1, merge order only. A separate release because of KD4.

### U5. Results beside the plan

- **Goal:** Write next week while looking at the last one.
- **Requirements:** R7.
- **Files:** `src/pages/Plan.tsx`, `src/pages/Day.tsx`, `src/pages/DayResults.tsx`, `src/pages/Client.tsx`, `src/lib/training.ts`, `src/lib/done.ts`, `tests/done.test.ts`, `tests/e2e/training.e2e.ts`.
- **Approach:** With one person chosen, each section in the calendar shows a check and its result. With a team, it shows how many finished. A "Results" side panel on a laptop, and a sheet on a phone, lists people per section with planned against lifted. Move the week results from `Client.tsx` into the shared part instead of writing them twice.
- **Test scenarios:**
  - Two of four sets logged shows as started, not finished.
  - A section for five people with three done shows 3 of 5.
  - Someone with their own version of that day isn't counted in the shared one.
  - A day in the future shows no "missed".
- **Verification:** The coach never leaves the plan to see how a section went.

### U6. Comments on a result

- **Goal:** Talk about a result where it is.
- **Requirements:** R8, KD5, KTD5.
- **Files:** `supabase/migrations/<stage 2>.sql`, `src/lib/social.ts`, `src/lib/outbox.ts`, `src/pages/DayResults.tsx`, `src/pages/Session.tsx`, `src/pages/Talk.tsx`, `supabase/functions/notify/index.ts`, `tests/social.test.ts`.
- **Approach:** `messages.part_id` is optional and must belong to the same workspace. In the talk, a comment shows the section and day above it, and opens them. `message_notice` says "commented on your Back squat" without the words of the comment.
- **Test scenarios:**
  - A comment shows under the result, in the talk and in the inbox, and reading it in one marks it read in all.
  - A client can't comment on someone else's result, or on a section they can't see.
  - Deleting the section keeps the comment in the talk.
  - Sending twice after a lost connection sends one comment and one notice.
- **Verification:** A comment and its answer work in both directions.

### U7. Plans running out and feedback over time

- **Goal:** Know who needs a plan before they have none.
- **Requirements:** R9, R10, AE2.
- **Files:** `src/lib/needs.ts`, `src/pages/Clients.tsx`, `src/pages/Client.tsx`, `src/ui/FeedbackMonth.tsx`, `tests/social.test.ts`, `tests/training.test.ts`.
- **Approach:** `stateOf` gets the last planned day in place of `ahead`. The dot is separate from the reason someone needs the coach, and has words for people who can't tell the colors apart. Red counts as needing the coach. Feedback uses the existing two ratings. The team month reads the same rows and shows an average with how many answered.
- **Test scenarios:**
  - Covers AE2.
  - Only a team plan ahead counts as planned for its members.
  - A rest day tomorrow with a workout after it stays green.
  - Pain is still shown first when the plan has also run out.
- **Verification:** The client list answers "who do I write for today" without opening anyone.

### U8. Choose when a plan is visible

- **Goal:** Plan ahead without showing everything.
- **Requirements:** R11, AE3, KTD4.
- **Files:** `supabase/migrations/<stage 2>.sql`, `src/lib/training.ts`, `src/pages/PublishSheet.tsx`, `src/pages/Plan.tsx`, `src/pages/Day.tsx`, `src/pages/Today.tsx`, `tests/publish.test.ts`.
- **Approach:** A rule belongs to everyone, a team or a person; the most personal one wins. Changing a rule recalculates days not visible yet and never hides one already shown. "Show now" is on the day. The coach sees a small clock on hidden days, and the client preview says when it appears. A client's empty week says when the next plan comes, without its content.
- **Execution note:** Write the access tests first.
- **Test scenarios:**
  - Covers AE3, with the direct request.
  - The hour is right in the weeks when summer time starts and ends.
  - A hidden section isn't in reminders, group results or the count of planned days a client sees.
  - Moving a visible section into a hidden week hides it, unless someone logged it.
  - No rule means visible at once, as today.
- **Verification:** With no rule set, nothing changes for anyone.

### U21. The whole week for a client on a laptop

- **Goal:** A client sees the week at once, not one day at a time.
- **Requirements:** R32.
- **Files:** `src/pages/Today.tsx`, `src/pages/ClientWeek.tsx`, `src/app.css`, `tests/e2e/training.e2e.ts`.
- **Approach:** From 900 px wide, Today has Day / Week. The week reuses the coach's grid without its tools, and `prescription` with the client's own bests. Phones keep the day view.
- **Test scenarios:**
  - 80% of a 100 kg best reads 80 kg in the week as well as in the day.
  - A finished section shows its result, also before it was sent.
  - A day that is different for this person shows only their own sections.
  - Days hidden by U8 are not in the week.
- **Verification:** The week and the day never disagree about what is planned or done.

### U22. Profile beside the plan

- **Goal:** Write for the person, without opening another page.
- **Requirements:** R33.
- **Files:** `supabase/migrations/<stage 2>.sql`, `src/lib/social.ts`, `src/pages/Questions.tsx`, `src/pages/You.tsx`, `src/pages/Client.tsx`, `src/pages/ProfilePanel.tsx`, `src/pages/Plan.tsx`, `src/pages/Privacy.tsx`, `tests/social.test.ts`.
- **Approach:** Add `goal_day`, `equipment` and `slots` to `intake`, whose rules already let only the person and their coaches read it. `days` stays and is kept in step with `slots`, because older versions of the app read it. The four questions stay four; the rest is filled in later from You. With one person chosen in Plan, a panel on a laptop and a sheet on a phone show the profile and the coach's private notes. `coach_notes` holds one note per person and old versions of the app write to it, so it stays, and further notes with titles get a new table with the same rules. Equipment is a list of places, each with its own things.
- **Test scenarios:**
  - Answers given before this stage show unchanged.
  - An old version of the app saves its answers and the new fields stay.
  - A teammate can't read any of it, and private notes never reach the client.
  - The private note written before this stage is still there, first in the list.
- **Verification:** The coach writes a week without leaving Plan to look something up.

### U24. Labels and a due day

- **Goal:** Find and plan for people who train alike, and decide by hand when the next plan is due.
- **Requirements:** R36, R37.
- **Files:** `supabase/migrations/<stage 2>.sql`, `src/lib/needs.ts`, `src/lib/data.ts`, `src/pages/Clients.tsx`, `src/pages/Client.tsx`, `src/pages/SendSheet.tsx`, `tests/social.test.ts`, `tests/training.test.ts`.
- **Approach:** A `labels` table and a link table, both readable by coaches only. The client list filters by label, team and state. "Send to" lists labels above people, and a label only picks the people who have it now. `due_on` sits beside the private notes, never in a row the client can read. Once a plan reaches past that day, the app counts by itself again.
- **Test scenarios:**
  - A client can't read their labels or due day, not even through a direct request.
  - Someone with two chosen labels gets the plan once.
  - A due day on Friday makes the person orange on Thursday, although plans exist until Sunday.
  - Deleting a label takes it off everyone and changes no plan.
- **Verification:** With no labels, the client list looks the same as before.

### PR3: Records and scores

`Waits on:` PR2, merge order only. A separate release because of KD4.

### U9. Records with history

- **Goal:** Follow every kind of record, not only one rep max.
- **Requirements:** R12, R13, KTD6.
- **Files:** `supabase/migrations/<stage 3>.sql`, `src/lib/records.ts`, `src/lib/test.ts`, `src/lib/plates.ts`, `src/lib/outbox.ts`, `src/pages/Records.tsx`, `src/pages/Best.tsx`, `src/pages/Results.tsx`, `src/pages/Client.tsx`, `tests/records.test.ts`, `tests/plates.test.ts`.
- **Approach:** The migration fills `records` from `best_lifts` and from logged tests. Records replaces the lists of best lifts and tests with one page: search, last value, change, and groups for lifts, running and ergs, gymnastics, and benchmarks. One record shows its line, percentages from 50 to 100, and the plates for a 20 or 15 kg bar. A wrong entry can be deleted, and the best goes back to the one before.
- **Test scenarios:**
  - After the migration everyone's bests and tests are the same as before.
  - A better time is lower, and better meters are higher.
  - 82.5 kg on a 20 kg bar is 25 + 5 + 1.25 on each side.
  - Deleting a mistaken 200 kg brings back 100 kg and the weights in the plan follow.
  - A phone with the old version saves a best and it appears in the history.
- **Verification:** The coach sees each client's records on the client's page.

### U10. Percent of any record

- **Goal:** Give a pace the way a weight is given.
- **Requirements:** R14, AE4, KTD7.
- **Files:** `src/lib/workout.ts`, `src/lib/records.ts`, `src/pages/Section.tsx`, `src/pages/Today.tsx`, `src/pages/Session.tsx`, `src/pages/Day.tsx`, `tests/workouts.test.ts`, `tests/records.test.ts`.
- **Approach:** An exercise can name the record it counts from. Left alone, it is that exercise's own one rep max. A run, row, ski or bike also shows its pace. A missing record asks for it, the way a missing best does now.
- **Test scenarios:**
  - Covers AE4.
  - 500 m at 80% of a 2000 m row of 7:00 shows 2:11.
  - 60% of 25 pull-ups shows 15, and 50% of 1 shows 1.
  - A front squat can count from the back squat best.
- **Verification:** Plans that only use % of best show the same weights as before.

### U11. More scores

- **Goal:** Score a section by what matters in it.
- **Requirements:** R15, R16, R17, KTD8.
- **Files:** `supabase/migrations/<stage 3>.sql`, `src/lib/score.ts`, `src/lib/workout.ts`, `src/lib/format.ts`, `src/pages/Section.tsx`, `src/pages/ScoreForm.tsx`, `src/pages/Session.tsx`, `src/pages/DayResults.tsx`, `src/ui/TimeForm.tsx`, `tests/score.test.ts`, `tests/format.test.ts`.
- **Approach:** The format still picks the usual score. "Score" in the section settings changes it and adds more. The client sees one form with all of them. Words are only seen by that client and their coaches. The usual score is stored in `settings`, and a format that brings its own score still wins.
- **Test scenarios:**
  - Every kind saves, shows and can be corrected.
  - A heart rate of 0 and a face of 6 are refused in the database too.
  - "Stopped by the cap" swaps the time for rounds and reps.
  - Changing the score after someone logged keeps their old result readable.
- **Verification:** Sections written before this stage ask for the same result as before.

### U12. Rankings and own benchmarks

- **Goal:** Compare any countable result, today and over time.
- **Requirements:** R18, R19, AE5, KTD9.
- **Files:** `supabase/migrations/<stage 3>.sql`, `src/lib/social.ts`, `src/pages/Group.tsx`, `src/lib/templates.ts`, `src/pages/ReadySheet.tsx`, `src/pages/Records.tsx`, `src/pages/Privacy.tsx`, `src/pages/Join.tsx`, `tests/social.test.ts`, `tests/ranking.test.ts`.
- **Approach:** `ranking` keeps today's rules on who sees whom, levels, hiding and cheers. A benchmark is a template of its own kind; sections made from it carry its id, and results are matched by id instead of by name. The privacy page and the join page say that scores, not only times, are shared.
- **Test scenarios:**
  - Covers AE5.
  - Equal scores share a place.
  - Words, faces and heart rate are never in a ranking.
  - Someone who hides their results isn't in any ranking.
  - A benchmark renamed in between still compares with last time.
  - The old version of the app still shows times.
- **Verification:** A new stranger, teammate and coach test passes for the new function.

### PR4: Programs

`Waits on:` PR3, merge order only. A separate release because of KD4.

### U13. Programs by day number

- **Goal:** Write a program once and start it for anyone, any day.
- **Requirements:** R20, R21, AE6, KD7, KTD10.
- **Files:** `supabase/migrations/<stage 4>.sql`, `src/lib/programs.ts`, `src/pages/Programs.tsx`, `src/pages/Program.tsx`, `src/pages/Plan.tsx`, `src/pages/Today.tsx`, `src/pages/Client.tsx`, `src/main.tsx`, `tests/programs.test.ts`, `tests/e2e/training.e2e.ts`.
- **Approach:**
  1. The plan's week grid also works with Day 1 to Day 7 in place of dates.
  2. `start_program` runs in the database, once per start, for a coach or the person it was given to.
  3. The person's own days sit beside team sections, not in their place.
  4. Program days are visible as soon as it starts, whatever the publish rule says.
- **Test scenarios:**
  - Covers AE6.
  - Tapping Start twice, or on two phones, starts it once.
  - A client can't start a program that wasn't given to them, or read its days first.
  - Today shows "Day 3 of 28".
  - Two programs at once show both.
- **Verification:** Changing the program afterwards leaves people in it as they were.

### U14. A plan before someone joins

- **Goal:** No empty app on the first day.
- **Requirements:** R22.
- **Files:** `supabase/migrations/<stage 4>.sql`, `src/lib/data.ts`, `src/pages/Clients.tsx`, `src/pages/Join.tsx`, `src/pages/Today.tsx`, `supabase/functions/join/index.ts`, `tests/programs.test.ts`, `tests/database.test.ts`.
- **Approach:** An invite can carry a program: an existing one, or one written for this person with "Write their plan". `accept_invite` gives it to them, and Today asks for the start day in place of "is writing your first week". Withdrawing the invite deletes a plan written only for it, after a question.
- **Test scenarios:**
  - A person joins by link and by Google, and finds the plan both times.
  - An expired link leaves the plan with the coach, who can put it on a new link.
  - The join page doesn't show the plan before someone signs in.
- **Verification:** Inviting without a plan works as today.

### U15. Versions of a section

- **Goal:** One workout, right for beginners and for the strong.
- **Requirements:** R23, KD6.
- **Files:** `supabase/migrations/<stage 4>.sql`, `src/lib/workout.ts`, `src/pages/Section.tsx`, `src/pages/Session.tsx`, `src/pages/Today.tsx`, `src/pages/Group.tsx`, `tests/versions.test.ts`.
- **Approach:** `versions` on the section holds a name, a short description and exercises for each extra one. Score and format are shared. The log keeps which version was done, and the ranking has a tab per version when there are several. The offered version is the one that person last did under the same name.
- **Test scenarios:**
  - A client picks Intermediate and is offered Intermediate next time.
  - Switching after logging a set asks first, and keeps the sets if they say no.
  - Deleting a version someone did keeps their results.
  - People who did different versions are not ranked together.
- **Verification:** Sections with one version look the same as before.

### U16. One section for several teams

- **Goal:** A challenge between teams.
- **Requirements:** R24, AE7, KTD11.
- **Files:** `supabase/migrations/<stage 4>.sql`, `src/lib/workout.ts`, `src/lib/training.ts`, `src/pages/Section.tsx`, `src/pages/Plan.tsx`, `src/pages/Group.tsx`, `tests/teams.test.ts`, `tests/social.test.ts`.
- **Approach:** "Also for" in the section settings lists the other teams. The read policy, `ranking`, `due_reminders` and `isFor` all learn it in this unit, through one shared database function. The section shows a small mark in each team's plan.
- **Test scenarios:**
  - Covers AE7.
  - Someone in neither team can't see the section or its ranking.
  - Taking team B out keeps the results its people logged, and stops showing the section to them.
  - Everyone's sections still have one ranking without this setting.
- **Verification:** Changing the section in one team's plan shows in the other.

### U23. Training phases

- **Goal:** See what a week is for, months ahead of a race.
- **Requirements:** R34.
- **Files:** `supabase/migrations/<stage 4>.sql`, `src/lib/phases.ts`, `src/pages/PhaseSheet.tsx`, `src/pages/Plan.tsx`, `src/pages/Month.tsx`, `tests/phases.test.ts`.
- **Approach:** A `phases` table: person or team, name, first day, last day, optional weekly load to aim for. Phases of one target can't overlap. `focus` holds up to three words per weekday. The week view shows the name and week number, the month view a line along the weeks, and the load bars the aim when there is one. Clients see the name of their phase, not the aim.
- **Test scenarios:**
  - A phase from Monday 4 January for 4 weeks ends on Sunday 31 January.
  - An overlapping phase is refused in the database too.
  - A person's own phase shows in place of their team's.
  - 12 weeks before the goal day reads "12 weeks to go", and the day itself reads "Today".
- **Verification:** Removing a phase changes no section.

### PR5: Team and media

`Waits on:` PR4, merge order only. A separate release because of KD4.

### U17. Team chat and one message to many

- **Goal:** Talk to a team at once.
- **Requirements:** R25, R26.
- **Files:** `supabase/migrations/<stage 5>.sql`, `src/lib/social.ts`, `src/lib/outbox.ts`, `src/pages/Messages.tsx`, `src/pages/Talk.tsx`, `src/pages/TeamSheet.tsx`, `src/pages/Clients.tsx`, `src/pages/Privacy.tsx`, `supabase/functions/notify/index.ts`, `tests/social.test.ts`.
- **Approach:** Team messages get their own tables, so the rules that keep one-to-one talks private don't change. A coach can delete any message, and people their own. Someone new sees messages from the day they joined. Notices for team chat have their own switch, off at first. "Write to" on the client list sends separate one-to-one messages.
- **Test scenarios:**
  - Someone who left the team can't read or write, not even old messages.
  - With the chat off, writing is refused in the database.
  - A message to five people makes five talks, and nobody sees who else got it.
  - One person's unread mark doesn't change another's.
- **Verification:** The one-to-one tests pass unchanged.

### U18. Media library, tips and text styles

- **Goal:** Show, not only tell.
- **Requirements:** R27, R28, KTD12.
- **Files:** `supabase/migrations/<stage 5>.sql`, `src/lib/media.ts`, `src/lib/rich.ts`, `src/pages/Media.tsx`, `src/pages/MediaSheet.tsx`, `src/ui/Note.tsx`, `src/pages/Section.tsx`, `src/pages/Session.tsx`, `src/pages/Today.tsx`, `vercel.json`, `tests/media.test.ts`, `tests/rich.test.ts`.
- **Approach:** A private `media` bucket with a folder per workspace. `vercel.json` must allow pictures and videos from the Supabase address, or the browser blocks them. Notes are stored as plain text with `**bold**`, `_italic_`, `[text](https://…)` and `---`, and shown without ever becoming HTML. A section counts as filled in when it has media.
- **Test scenarios:**
  - A client opens a picture in their plan, and a client of another coach can't, even with its path.
  - A file over 50 MB or of another type is refused before the upload and by the bucket.
  - `[x](javascript:alert(1))` and `<img onerror>` show as plain text.
  - Notes written before this look the same.
  - Deleting a picture used in a plan says where it is used first.
- **Verification:** Works on the built app with the security headers on, not only in `npm run dev`.

### U19. Pictures and videos with a result

- **Goal:** The coach can see a lift.
- **Requirements:** R29.
- **Files:** `supabase/migrations/<stage 5>.sql`, `src/lib/media.ts`, `src/lib/social.ts`, `src/pages/Session.tsx`, `src/pages/Talk.tsx`, `src/pages/DayResults.tsx`, `src/pages/Privacy.tsx`, `tests/media.test.ts`.
- **Approach:** The file belongs to a comment from U6. Uploads can be continued after a lost connection, and the written part of the comment is sent right away. The person or a coach can delete it, which deletes the file too.
- **Test scenarios:**
  - A teammate can't open a video from someone's result.
  - The upload stops halfway and continues when there is a signal.
  - Someone who leaves the group takes their videos with them.
  - An iPhone video plays on the coach's laptop, or offers a download when the browser can't play it.
- **Verification:** Tried once on a real iPhone and a real Android phone.

### U20. Print a week, more coaches, first steps

- **Goal:** Close the small gaps with Strivee.
- **Requirements:** R30, R31.
- **Files:** `supabase/migrations/<stage 5>.sql`, `src/pages/Plan.tsx`, `src/app.css`, `src/pages/You.tsx`, `src/lib/data.ts`, `src/pages/FirstSteps.tsx`, `tests/database.test.ts`, `tests/e2e/app.e2e.ts`.
- **Approach:** Printing uses a page style, and the phone or laptop saves it as PDF. `create_invite` accepts a role, and only a coach can invite a coach, after a question that says what they will see. The workspace remembers its first coach. First steps are: add a person, write a day, invite someone, and disappear once done.
- **Test scenarios:**
  - A client can't make an invite for a coach.
  - A second coach sees every client, and can't remove the first one.
  - A coach who was removed sees nothing from that moment.
  - A full week prints on at most two A4 pages with nothing cut off.
- **Verification:** A second coach can plan and answer, and both coaches get notices.

---

## Deep Analysis

Done on 2026-12-28 by comparing every item of the Strivee study with this plan and with the code on `everything`. Nothing new was read from Strivee for it.

### What the first plan missed

| Seen in Strivee | In Coach App | Now |
|---|---|---|
| A client's week in seven columns on the web | One day at a time | U21 |
| Goals, equipment and availability beside a 1:1 plan | Goal, days and pain, asked once, shown only on the client page | U22 |
| Periodization beside a 1:1 plan | Nothing | U23 |
| Records sorted into groups | One list | Added to U9 below |

### What the second walk through Strivee added

The coach screens for training were opened again on 2026-12-28 by hand, with their menus, filters and forms. Forms were closed without saving.

| Seen in Strivee | Now |
|---|---|
| Templates have a type and tags, with a filter | R3, U2 |
| Copied blocks stay ready to paste on any day until cleared | R4, U3 |
| Month view: copy, save or tick a whole week | R5, U4 |
| Blocks fold to two lines, with marks for score, load and tips | R35, U4 |
| Results in the calendar can be turned off | R7, U5 |
| Month of feedback for a whole program | R10, U7 |
| Groups (labels) for 1:1 clients | R36, U24 |
| Due day set by hand | R37, U24 |
| Equipment for home, gym and travel; several notes with titles | R33, U22 |
| Usual score for group and for 1:1 programs | R15, U11 |
| Tags on own benchmarks | R19, U12 |
| Level, days per week and minutes on a program; archive | R20, U13 |
| Focus words for each weekday in a phase. Strivee doesn't show them to the client on the web | R34, U23 |
| A variant has a short description for clients | R23, U15 |

Left out on purpose: roles for extra coaches (Strivee has Admin, Programming, Financial and Marketing, and here a coach can do everything as in R31), blocking screenshots, export to another Strivee account, emails to many clients, sorting and grouping in the program picker, and everything for selling.

Not opened this time: storefront, coupons, payouts, subscription and invoices, because they are only for selling. Still unseen: results with real data and the phone app.

### What the code says about the hard parts

- **Hiding a plan (U8) touches six places, not one.** The read policy on `workout_parts` covers the app's own queries and the checks on new logs. These skip it and need the same rule: `private.in_group_part`, `group_results`, `cheer` through it, `cheer_notice` and `due_reminders`. One function, `private.is_visible(part, person)`, should serve all of them.
- **A log keeps its own `day`.** Moving a section that someone logged would leave the result on the old day. That is why U3 refuses it. U13 must do the same when a start day changes.
- **`group_results` matches earlier results by section name, and only for times.** U12 therefore replaces it instead of extending it, and matches by benchmark id first and by name second.
- **`group_results` accepts any past day with the same name.** A renamed section loses its history today. U12 fixes it only for benchmarks, which is enough.
- **Records from two sources can disagree.** `best_lifts` is one row that is overwritten, `records` is a list. The trigger in U9 writes in one direction only, `best_lifts` to `records`. Deleting a record recalculates the best in the same database call.
- **Results beside the plan (U5) read a lot.** A team of 20 with 8 exercises of 4 sets on 4 days is about 2,500 rows a week. Reading stays limited to the days on screen, and the month shows only finished or not, from `part_logs`.
- **`intake` answers can be given only once.** U22 needs an edit screen before it needs new columns.

### Order of work inside each stage

- Stage 1: U1, U4, U2, U3. Load needs only U1, and copying needs templates.
- Stage 2: U8 first, because every later screen has to respect it. Then U5, U6, U7, U24, U22, U21.
- Stage 3: U9, U10, U11, U12.
- Stage 4: U13, U14, U23, U15, U16. U16 last, because it changes who can read a section.
- Stage 5: U18, U19, U17, U20.

### State of stage 1

All five stages are built and reviewed on this branch (28 December 2026). All 522 unit and database tests and all 443 browser tests passed at 9ee3bab. Nothing is live: the five migrations from `20261228190000_faster_plans.sql` to `20261228230000_team_and_media.sql` aren't applied to the live database, and `main` (dae9042, live since 29 December with cooldown, formats and tests) doesn't have this work. This branch already contains that `main`. Both wait until Vlad has tried it locally and said yes. Not tried yet: real phones, uploads and access rules on the real Supabase project, and printing in Safari.

---

## Verification Contract

| When | Check | Passes when |
|---|---|---|
| Every unit | `npm run lint`, `npm run build`, `npm test` | All pass, including the database rules in memory |
| Every unit | `npm run test:e2e` | Phone and laptop runs pass |
| Every stage | Apply the migration to a copy of the live structure, then run the previous release against it | Old screens still load and save |
| Every stage | `npm run practice`, tried by Vlad | Vlad says yes |
| Every stage | Supabase security advisors after the migration | Nothing new is reported |
| Stages 3 and 5 | Read the privacy and join pages | They say what is shared now |

---

## Risks

- **Old versions on phones.** The app stays open for days. The "only adds things" rule and KTD9 cover it.
- **Hidden plans leaking.** Several database functions skip the normal read rule. U8 and U16 list them and test each one.
- **Strivee's terms.** [Section 6](https://strivee.app/terms) doesn't allow AI agents or scrapers to collect its content, whatever the purpose. Its rule on competing products doesn't fit here: the app is private, for Vlad and friends, and won't be sold. No Strivee text, pictures or code is used, and every screen follows Coach App's own design.
- **Plan.tsx grows too much.** U3, U4, U5, U8 and U13 all touch it. Each puts its new part in its own file.
- **Space for videos.** A free Supabase project has a limited amount of storage. Check use before stage 5 and choose then between a paid plan and links only.

## Open Questions

- Fit Level needs its own formula if Vlad wants it. Decide after stage 3, when records exist.
- The Strivee phone app hasn't been seen, only its website for clients. Vlad can look at it themselves and describe what matters before stages 3 and 4.
- Morning and evening sessions on one day: sections have an order but no time of day. Decide in U22, where availability gets one.

## Definition of Done

- Every requirement works on a phone and a laptop, and each acceptance example has a test.
- Each stage was tried and accepted by Vlad, its migration was applied before `main`, and parkgym.fit serves it.
- Results, bests and plans from before are unchanged.
- README and the privacy page describe the new rules.
- `group_results`, and any code tried and dropped on the way, is gone after the stage that no longer needs it.
