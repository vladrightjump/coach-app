---
title: Strivee's Features, Screen by Screen - Plan
type: feat
date: 2026-12-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Strivee's Features, Screen by Screen - Plan

This goes with [the feature plan](2026-12-28-1749-feat-strivee-features-plan.md). That one says what the app must do (R1 to R37) and how each unit works (U1 to U24). This one says where everything lives, what every screen shows in every state, and which units can be built at the same time. When they differ on a screen, this one wins. When they differ on a rule or on data, the feature plan wins.

## Goal Capsule

- **Objective:** Add 24 features without making any screen harder to read than it is today.
- **Authority:** Requirements, then the key decisions of both plans, then the designs in Elyx, then this page.
- **Execution profile:** Design first, in Elyx. Then five stages, each one pull request, built by several workers where the files don't collide and checked by separate reviewers. Nothing goes live before Vlad has tried it.
- **Stop conditions:** The ones of the feature plan. Also stop when a screen needs a control that the design system doesn't have: design it first.

---

## Product Contract

### Summary

The coach gets one calm plan page with layers that can be switched on, a panel beside the plan with the person's results, profile and notes, and a Library for everything that can be reused. The client keeps three tabs. New things appear inside the workout, where they are needed, and stay away when the coach doesn't use them.

### Problem Frame

Stage 1 already shows the problem. The plan page has four rows of controls before the first workout: people, week or month, templates and select, then load. Stages 2 to 5 would add at least eight more: results, fold, publish time, phases, print, profile, versions, teams. Strivee solves this with small icons and side drawers, and FITR with menus on every card. Neither is calm.

### Approaches weighed

| Approach | Good | Bad |
|---|---|---|
| A. Put each feature next to what it changes, as its own button | Everything is found at once, quick to build | The plan page fills up. Stage 1 is already at the limit |
| B. One calm page. What you look at is a layer, what you do is in one menu, what you look up is a panel beside the plan | The week stays the largest thing. Same places on every screen | One more tap for rare actions |
| C. A separate "coach desk" page for one person with everything on it | Very strong for one-to-one | Teams and groups need a second page that does nearly the same |

**B is chosen.** It takes from C the panel beside the plan, so one person's results and profile are there without a second page.

### Key Decisions

- KD8. **Three kinds of place on the plan page.** Layers (Exercises, Results, Load) change what is shown. The More menu holds actions on the week. The panel holds what you look up about the person or team. A new feature goes to one of the three, never into a new row. Governs R5, R6, R7, R11, R30, R33, R34, R35.
- KD9. **Exercises becomes Library.** It holds exercises, templates, programs, benchmarks and media, because all of them are things the coach writes once and uses again. The bar keeps five places. Governs R3, R19, R20, R27.
- KD10. **The client's bar doesn't change.** Records live in Progress, team chat beside the coach's messages, programs and phases on Today. Governs R12, R20, R25, R34.
- KD11. **A section says what it has with small marks, and opens to say more.** A mark is an icon with a name for screen readers: score, tips, media, hidden, several teams, versions. Never a mark for something that isn't there. Governs R11, R23, R24, R27, R35.
- KD12. **Settings of a section are a list of lines, and each line opens its own page in the same sheet.** Each line says its present value, such as "Score: time, and calories". This keeps the sheet short with ten settings in it. Governs R6, R15, R16, R23, R24, R27, R28.
- KD13. **A color is never the only sign.** Green, orange and red on the client list always come with words, such as "Until Friday". They use the present mark colors, so no new color is added. Governs R9.
- KD14. **What isn't used isn't shown.** No labels, no label filter. No phase, no phase line. One version, no choice. Someone who only writes simple plans sees the app they know today.

### Key Flows

- F1. **Write next week for one person.** Plan, tap Mihai, the panel opens on Results of this week. Add a template or copy last week. Change loads. The day bars show the load against last week. Done. *Covers R1 to R7, R33, R35.*
- F2. **Give one plan to several people.** Tick days in the week or a whole week in the month, Send to, choose a label and two more people, choose the first day. One Undo. *Covers R4, R5, R36.*
- F3. **Monday morning.** Clients opens with who needs an answer and whose plan runs out. Filter "Runs out", open the first one, land in their empty week with the panel open. *Covers R9, R10, R37.*
- F4. **Decide when they see it.** Plan, More, "When they see it", choose week, Sunday, 18:00. Hidden days get a clock. One day can be shown now. *Covers R11.*
- F5. **Train.** Today says the phase and the focus of the day. Open a section, choose a version if there are several, look at tips and pictures, log sets, give the score. A finished section shows the result and "Say something". *Covers R1, R15, R16, R17, R23, R27, R28, R34.*
- F6. **Talk about a result.** The coach opens the day's results, writes under Mihai's squat. Mihai gets a notice, answers under the same result, and adds a video. *Covers R8, R29.*
- F7. **Know what you can do.** Progress, Records, Back squat: the line, percentages, plates on the bar. *Covers R12, R13, R14.*
- F8. **Run a program.** Library, Programs, write Day 1 to Day 28, Give to, choose people. They pick the first day. Stop it from their page. *Covers R20, R21, R22.*
- F9. **A challenge for two teams.** Section settings, "Also for", choose Evening. Both teams see one ranking. *Covers R18, R24.*
- F10. **Write to many.** Clients, tick people or a label, Write to. Or open the team's chat. *Covers R25, R26.*
- F11. **A new coach.** First steps on Clients: add a person, write a day, invite. The list goes away when done. *Covers R31.*

### Scope Boundaries

The feature plan's boundaries hold. Added here:

- No dark or light choice in the app. It follows the phone, as today.
- No drag and drop between people. Sending covers it.
- No new style. The approved look stays: Onest, one pastel per kind of training, black for the one main action.

---

## Screen map

The coach has five places and the client three. New ones are bold.

```mermaid
flowchart LR
  subgraph Coach
    P[Plan] --> P1[Week S1] & P2[Month S2] & P3[Day S4]
    P --> P4[Panel beside S3]
    C[Clients S6] --> C1[Client S7]
    L[Library] --> L1[Exercises] & L2[Templates S8] & L3[Programs S9] & L4[Benchmarks S10] & L5[Media S11]
    I[Inbox S12]
    Y[You S13]
  end
  subgraph Client
    T[Today S14] --> T1[Session S15] & T2[Week on a laptop S16]
    G[Group S17]
    R[Progress S18] --> R1[Record S19]
    M[Messages S20]
    V[You S21]
  end
```

Every screen below lists: what is on it, its states, and the units that touch it. "Laptop" is 900 px and wider, "phone" is narrower. All of them follow four common rules:

- **Waiting:** the same gray card bones as today. Never a spinner.
- **Failed:** the present "Try again" block. What was loaded before stays visible.
- **No signal:** reading what was opened before works. Logging, feedback, messages and comments wait in the outbox. Everything the coach saves says at once that there is no connection, and keeps what was typed.
- **Long names and many people:** names wrap, lists scroll, and nothing pushes a button off the screen.

### S1. Plan, week (`/plan`, coach)

| Place | Laptop | Phone |
|---|---|---|
| Title row | Week, arrows. On the right: Week or Month, Show, More | Day name, arrows, More |
| People row | Everyone, teams, people. Past seven, a last chip "Find" opens a searchable list with labels | The same row, scrolls sideways |
| Phase line (U23) | One line over the days it covers: "Build, week 2 of 4", "9 weeks to go" | Under the week strip |
| Day heads | Weekday, date, load bar with its number when Load is on, focus words | In the week strip and one line under it |
| Sections | Card per section. Fold to names when Exercises is off. Marks at the top right. A check or "3 of 5" when Results is on | Pile of cards for one day |
| Panel | S3, on the right, when open. The week narrows, it isn't covered | A sheet |

- **Show** is a small menu with three switches: Exercises, Results, Load. The choice is kept on the device. Results is on by itself when one person or team is chosen.
- **More** has: Select, Add a template, Save this week as a template, Copy last week here, When they see it, Training phase, Print this week.
- **Ticking:** hold a section on the phone, or Select. The bar at the bottom says how many are chosen, and has Copy, Move, Send to, Delete. A tick on the day head takes the whole day.
- **Paste:** after Copy, a bar says "4 sections copied" with Clear, and every day has a Paste button in place of the plus.
- **States:** empty week with "Copy last week here" and "Add a template"; hidden day with a clock and "They see it Sunday, 18:00"; day different for this person; someone on a program ("Day 8 of 28" on the card); nothing chosen with 30 people.
- **Units:** U3, U4, U5, U8, U13, U16, U20, U22, U23, U25.

### S2. Plan, month (`/plan?view=month`, coach)

- Weeks as rows, seven days. A day shows the section names in their colors, up to three, then "2 more". On the phone a day shows only color bars.
- At the start of each row: a tick for the whole week, and its load. A ticked week can be copied, sent, saved as a template or deleted with the same bar as S1.
- The phase is a line over the weeks. Tapping a day opens S4.
- **States:** empty month, month with only shared days, weeks that belong to two months.
- **Units:** U4, U3, U23.

### S3. Beside the plan (panel or sheet, coach)

Three tabs: Results, Profile, Notes. For Everyone or a team only Results.

- **Results** for one person: the sections of the shown week, planned against done, with the reason when it was skipped. For a team: each section with "3 of 5" and a tap to the people. Each result opens S5.
- **Profile:** goal and days left, trains on (mornings, afternoons), what hurts in the engine color, equipment by place, records used by this week's plan. Only the coach's side; the person changes it in S21.
- **Notes:** the first private note as today, then notes with a title. Saved when the box is left.
- **States:** no results yet, answers skipped ("Mihai didn't answer yet" with a button that writes to them), note not saved because of no connection.
- **Units:** U5, U22.

### S4. Day (`/day`, coach)

- As today: sections on the left, what they see on the right. A section keeps its exercises open (KD3).
- **Exercise card:** Sets, reps, weight, rest in one line. "Set each one" opens rows. The weight menu has: % of best, % of another record, kg or lb, RPE, RIR, % of body weight, none.
- **Section settings (KD12):** Name, Kind, Minutes, Effort and Day stay on the first page. Then lines: Score, Tips for them, Pictures and videos, Versions, Also for. Then actions: Move, Copy, Save as template, Save as benchmark, Delete.
  - *Score:* the usual one for the format is chosen. Below, "Also ask for" with up to four. "More is better" or "Less is better" only where both make sense.
  - *Versions:* one tab per version with name and one line on who it is for. The exercises of the chosen version show in the day.
  - *Also for:* teams with switches.
- **Add a section:** kinds, then "From your library" with templates, benchmarks and the ready-made ones in one list with filters. One entry instead of two buttons.
- **They see it:** a line at the top when the day is hidden, with "Show it now".
- **States:** unsaved changes, someone already logged a section (it can be changed, not moved), 30 exercises, no connection.
- **Units:** U1, U2, U8, U10, U11, U12, U15, U16, U18, U25.

### S5. Results of a section (sheet, coach)

- Head: section and day. People with their result, finished ones first. Tapping one opens sets with planned against lifted, the scores, words, media and the comments below, with a box to write in.
- With one person chosen it opens on that person.
- **States:** nobody yet, some finished, hidden from the group (the coach still sees it), a result waiting to be sent isn't here yet.
- **Units:** U5, U6, U11, U19.

### S6. Clients (`/clients`, coach)

- Title says who needs you. Below it, filters: All, Needs you, Runs out, then teams and labels when there are any.
- **Row:** picture, name, what is going on, how far the plan goes ("Until Friday" with a colored mark), days done, felt and energy.
- **Panel on a laptop:** as today, plus the last 7 days of feeling as seven small bars and the due day.
- **Ticking people** gives Write to and Add a label.
- First steps (U20) sit above an empty list. People with an invite show "Plan ready" when a plan waits for them.
- **States:** no clients, filter with nobody in it, 30 clients, invite expired.
- **Units:** U7, U14, U17, U20, U24.

### S7. Client (`/clients/$id`, coach)

- Head: name, labels, how far the plan goes with a tap to set the due day, Write to, Change the plan.
- Columns: their week with results; Records in place of Tests and Best lifts; Feeling, a month of small squares with the days of pain marked; Profile and notes; Program with "Day 8 of 28", Stop.
- **States:** just joined, on a program, left the group.
- **Units:** U7, U9, U13, U22, U24.

### S8. Templates (`/templates`, coach)

- Search, then chips: Sections, Days, Weeks, and types and tags that exist. Each row has its colors, name and what is in it.
- Opening one shows it as the client would see it, with Add to plan, Rename and tags, Delete.
- The sheet inside a day or week is the same list without Rename and Delete.
- **States:** none yet, with a line on how to save one; an exercise in it was deleted from the library.
- **Units:** U2, U27.

### S9. Programs (`/programs`, `/programs/$id`, coach)

- List: name, level, length, days a week, minutes, how many are on it. Archived ones behind a chip.
- One program: the week grid of S1 with Day 1 to Day 7 and "Week 2 of 4". The same cards, ticking, templates and load.
- Give to: people, labels, "They pick the first day" or a date.
- **States:** empty program, someone is on it ("Changes are for people who start later"), given but not started.
- **Units:** U13, U14.

### S10. Benchmarks (`/benchmarks`, coach)

- Own benchmarks first, then the ready-made HYROX and CrossFit ones. Tags and search.
- One benchmark: the workout, everyone's best and last result, Add to plan.
- **States:** none of your own, nobody did it.
- **Units:** U12.

### S11. Media (`/media`, coach)

- Grid of pictures, videos and links with a name. Add from the phone, or paste a link.
- One item: preview, name, where it is used, Delete.
- **States:** upload running with its progress, upload stopped, file too large with the limit, none yet.
- **Units:** U18.

### S12. Inbox (`/inbox`, coach)

- Talks as today, teams with a chat among them. A comment on a result shows its section above the bubble, and opens it. Pictures and videos open large.
- **States:** chat turned off, someone left, a message waiting to be sent.
- **Units:** U6, U17, U19.

### S13. You (`/you`, coach)

- As today, plus: When they see plans (for everyone), Usual score (teams and one-to-one), Coaches with Invite a coach.
- **Units:** U8, U11, U20.

### S14. Today (`/today`, client)

- Under the date: phase, week and focus of the day in one line. With a program: "Day 3 of 28".
- A card shows marks for tips and media. Closed and done, it shows the result and the last comment.
- A program that was given but not started is a card on top: what it is, how long, Pick the first day.
- **States:** nothing visible yet ("Next week shows up on Sunday at 18:00"), rest day, everything done, offline with results waiting.
- **Units:** U6, U8, U11, U13, U15, U18, U23.

### S15. Session (sheet, client)

- First step, only when there is something: versions to choose, tips, media. Then one exercise at a time as today. Then the scores in one form. Then how it went, with a picture or video.
- "I ran out of time" swaps the time for rounds and reps, only when there is a cap.
- **States:** set by set, RPE set without a planned weight, record missing ("What is your best 2000 m row?"), another version after logging, upload waiting for a signal.
- **Units:** U1, U10, U11, U15, U18, U19.

### S16. Week on a laptop (`/today?view=week`, client)

- Seven columns with their own weights. A done section shows its result. Tapping opens S15. No editing tools.
- **States:** hidden days, days different for them, today marked.
- **Units:** U21.

### S17. Group (`/group`, client and coach)

- As today, for every score that can be ranked. The head says what counts, such as "Rounds, more is better". Tabs for versions and levels. Stopped by the cap comes after everyone who finished, with "3 rounds + 10".
- **States:** nobody yet, tie, you hide your results, two teams together.
- **Units:** U12, U15, U16.

### S18. Progress (`/progress`, client)

- Records in groups: Lifts, Running and ergs, Gymnastics, Benchmarks. Search appears past ten. Below, lifts over time as today.
- **States:** none yet with "Add your first record", new record of this week marked with words.
- **Units:** U9, U12.

### S19. Record (sheet, client and coach)

- The value large, change since the last one, a line over time, then a table from 50 to 100 percent. For lifts: the bar with its plates for the chosen percent. For distances: time and pace.
- Add a result, delete a wrong one.
- **States:** one result only (no line), a time where less is better.
- **Units:** U9, U10.

### S20. Messages (`/messages`, client)

- One talk: opens at once, as today. With a team chat: a list of two, coach first.
- **Units:** U6, U17, U19.

### S21. You (`/you`, client)

- As today, plus Your answers: goal and date, days with morning or afternoon, what hurts, equipment by place. All can be changed. Says who can see it.
- **Units:** U22.

### S22. Print (from S1)

- A4, landscape, seven columns, black text and thin colored edges so little ink is used. Name and dates on top.
- **Units:** U20.

### S23. Join and first day (client)

- The join page doesn't change. When a plan waits, the first screen is "Your plan is ready" with Pick the first day.
- **Units:** U14.

---

## Design system: what is there and what is missing

Compared on 2026-12-28: `src/tokens.css`, `src/ui`, and the project in Elyx.

| Part | In the app | In Elyx | Do |
|---|---|---|---|
| Colors for cooldown and test, light and dark | Yes | No | Add to `tokens` |
| Sheet, dialog, toast, menu, search box, dropzone line while dragging | Yes | Drawn by hand inside screens or missing | Make controls and blocks |
| Section in the plan with its letter and exercises | Yes | Old card without letters | Redraw |
| Exercise editor row, set by set rows | Yes | No | Add |
| Load bars, meter | Yes | No | Add |
| Empty, failed, waiting, no signal | Yes | Only waiting | Add |
| Marks on a section | No | No | New: `marks` |
| Mark with words for how far a plan goes | No | No | New: `runway` |
| Line in settings that opens a page | No | No | New: `settingRow` |
| Sheet with pages | No | No | New: `pagedSheet`, header with back |
| Panel beside the plan with tabs | Client panel only | Client panel | New: `sidePanel` |
| Bar for ticked sections, bar for what is copied | First version | No | New: `actionBar` |
| Month day, phase line | First version, none | No | New |
| Comment under a result | No | Bubble only | New: `comment` |
| Score form for every kind | Time and rounds | Time | New: number, choice of five faces, words |
| Record line, percentages, bar with plates | No | No | New |
| Media tile, upload line | No | No | New |
| Tag for a label | No | `tag` | Reuse |

Rules for the new parts: only present tokens, at least 44 px to tap, a name for every icon, both themes, and motion under 300 ms that stops when the phone asks for less motion.

---

## Planning Contract

### Key Technical Decisions

- KTD13. **Make room before adding.** `Plan.tsx` and `Section.tsx` are split first, without changing what they do, so that later units have their own files. Every later unit adds a file and one line where it is used.
- KTD14. **One foundation per stage.** The migration, `save_day`, shared types and the stand-in server of a stage are written first by one worker and committed. The parallel work starts from there. This removes the four places where every unit would collide.
- KTD15. **Styles of a new part live beside it,** in `src/ui/<part>.css` or `src/pages/<page>.css`. `app.css` is changed by one worker at a time.
- KTD16. **`/exercises` keeps its address.** The other parts of the Library get `/templates`, `/programs`, `/benchmarks` and `/media`, and the bar shows Library for all five. Old links and notices keep working.
- KTD17. **What is shown on the plan page is in the address** when it changes the content (`view`, `who`), and on the device when it is taste (Exercises, Results, Load).

### New units

These three have no feature of their own. The others need them.

### U25. Make room on the plan and in a section

- **Goal:** The calm plan page of S1, with the features of stage 1 in their right places.
- **Requirements:** R5, R6, R35, KD8, KTD13.
- **Files:** `src/pages/Plan.tsx`, `src/pages/plan/PlanHead.tsx`, `src/pages/plan/Week.tsx`, `src/pages/plan/PartCard.tsx`, `src/pages/plan/MoreMenu.tsx`, `src/pages/plan/ShowMenu.tsx`, `src/pages/Section.tsx`, `src/pages/section/ExerciseCard.tsx`, `src/pages/section/Settings.tsx`, `src/lib/layers.ts`, `tests/e2e/faster.e2e.ts`, `tests/e2e/training.e2e.ts`.
- **Approach:** Move first, with the present tests passing. Then replace the row with Templates and Select by Show and More, and the load row by bars in the day heads.
- **Test scenarios:**
  - Everything that worked on the plan page still works by keyboard.
  - Turning Exercises off leaves only names, also after opening the page again.
  - A phone 360 px wide shows the title, people, week and the first section without scrolling.
  - With 12 people, the last chip opens a list with search.
- **Verification:** No more than two rows of controls above the week on a laptop.

### U26. Shared parts

- **Goal:** The parts of the design system that several units need, built once.
- **Requirements:** KD11, KD12, KTD15.
- **Files:** `src/ui/Menu.tsx`, `src/ui/Marks.tsx`, `src/ui/SettingRow.tsx`, `src/ui/PagedSheet.tsx`, `src/ui/SidePanel.tsx`, `src/ui/ActionBar.tsx`, `src/ui/Runway.tsx`, `src/ui/parts.css`, `src/ui/Icon.tsx`, `tests/ui.test.ts`.
- **Approach:** Each part follows its drawing in Elyx. A menu uses the same keys as `Pick`. Pages in a sheet slide 24 px and fade, and Back returns the focus to the line it came from.
- **Test scenarios:**
  - Arrow keys, Home, End and Escape work in a menu, and the focus comes back to its button.
  - Escape on a page inside a sheet goes one page back, and on the first page closes the sheet.
  - With less motion asked for, nothing slides.
- **Verification:** Used by at least two screens each by the end of stage 2.

### U27. The Library

- **Goal:** One place for what is written once and used again.
- **Requirements:** R3, KD9, KTD16.
- **Files:** `src/pages/Shell.tsx`, `src/pages/Library.tsx`, `src/pages/Templates.tsx`, `src/pages/TemplatesSheet.tsx`, `src/pages/Exercises.tsx`, `src/main.tsx`, `tests/e2e/app.e2e.ts`, `tests/e2e/faster.e2e.ts`.
- **Approach:** A row under the title switches between the parts. It shows only parts that exist, so stage 1 has Exercises and Templates.
- **Test scenarios:**
  - An old link to `/exercises?open=…` opens the exercise with Library chosen in the bar.
  - A client still opens the exercise list from their workout, and never sees templates.
  - A template renamed here keeps its tags and its place in plans made from it.
- **Verification:** The bar still has five places on a 360 px phone.

### Who builds what, and when

A wave starts when the one before is committed. Units in the same wave don't share a file, apart from the one line each named in its brief, which the host adds.

| Stage | Wave | Units at the same time | Shared files, one owner |
|---|---|---|---|
| 1 | 1 | Foundation 1 (template type and tags in the migration), then U26 | migration, stand-in server |
| 1 | 2 | U25 | `Plan.tsx`, `Section.tsx`, `app.css` |
| 1 | 3 | U2 with U27 · U3 with Paste · U4 with whole weeks | `Plan.tsx`: host |
| 1 | 4 | U1 finished, tests of the stage, screens looked at | host |
| 2 | 1 | Foundation 2, then U8 | migration, `save_day`, read policy |
| 2 | 2 | U5 with S3 and S5 · U7 with U24 · U21 | `Plan.tsx`: host |
| 2 | 3 | U6 · U22 | `Talk.tsx`: U6. `SidePanel` tabs: U22 |
| 3 | 1 | Foundation 3 | migration, `workout.ts` types |
| 3 | 2 | U9 · U11 | `Session.tsx`: U11 |
| 3 | 3 | U10 · U12 | `Session.tsx`: U10 |
| 4 | 1 | Foundation 4 | migration, `save_day` |
| 4 | 2 | U13 · U23 · U15 | `Section.tsx`: U15, `Today.tsx`: host |
| 4 | 3 | U14 · U16 | read policy: U16 |
| 5 | 1 | Foundation 5 | migration, bucket |
| 5 | 2 | U18 · U17 · U20 | `Privacy.tsx`: host |
| 5 | 3 | U19 | |

After each stage: reviewers for correctness, access rules, tests, simplicity, and the interface against Elyx. Their findings are fixed before the stage is given to Vlad.

### Assumptions

- "Implement using Elix" was read as: design the flows and missing parts in Elyx first, then build the app from those drawings.
- Vlad's request of 28 December, 18:39 is the yes to build all five stages on a branch. It isn't a yes to put any of them live.

---

## Verification Contract

| When | Check | Passes when |
|---|---|---|
| Every design | `elyx diagnostics .` and a rendered picture that was looked at | No errors, nothing cut off or overlapping |
| Every unit | The checks of the feature plan | They pass |
| Every screen | Pictures at 360, 390 and 1280 px, light and dark, with much and with no data | They match the drawing |
| Every screen | Keyboard only, and less motion | Everything can be reached, nothing slides |

## Definition of Done

- Every screen S1 to S23 has a drawing in Elyx, or a line here saying that it is unchanged.
- Every unit from U1 to U27 is built, reviewed and tried by Vlad.
- The overview in Elyx says what works and what doesn't, as it is on that day.

## Added after the plan

- **1:1, Teams and All (Vlad, 29 December 2026).** The Clients page and the row of people in Plan split into 1:1 clients, Teams and All. Someone in a team is listed under that team and not with the 1:1 clients. Someone in two teams is under both. Without a team nothing is split. The numbers on Clients say how many need the coach in each group, so nobody is missed. Choosing a group in Plan opens a plan from that group. Another coach is never among the 1:1 clients.
- **An invite says where they train (29 December 2026).** The coach picks 1:1 or one team when inviting a client, and can change it until they join. A team that was deleted meanwhile is left out. Migration `20261229090000_invite_team.sql`.
- **"All clients" in place of "Everyone"** for the shared plan, because 1:1 clients get it too.
- **Move people where they are listed (Vlad, 29 December 2026).** One sheet, "Where Dan trains", with 1:1 and every team to tick. It opens from the panel beside the list, from the client's page and from the bar for several ticked people. Only what was tapped changes, and the message after it has Undo.
- **The lists stay as they were (29 December 2026).** The filter, the search and whose plan is open are still there after a look at another page.
