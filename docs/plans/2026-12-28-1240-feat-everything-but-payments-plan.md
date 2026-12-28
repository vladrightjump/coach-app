---
title: Everything in the Elyx flows, except payments
type: feat
date: 2026-12-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
---

# Everything in the Elyx flows, except payments

## Goal

The app does what the flows in `design/elyx` (branch `claude/project-thread-jvrdtx`) show. Vlad, their friends and a few clients can use it instead of other apps. The Stack look stays. Payments are out.

## What the flows leave open, and what we chose

| Question | Choice |
|---|---|
| Who is in "the group" for a timed part? | Everyone who can see that part and saved a time. A part for one person has no group. |
| What are levels? | 1 to 3, set by the coach on the client's page. Tabs show only when results have more than one level. |
| What is "most improved"? | Seconds won against that person's last time in a part with the same name. |
| What do teammates see? | Name, time, improvement and cheers. Never sets, feedback, pain or notes. Anyone can hide their results in You. |
| Can the joining questions be skipped? | Yes, so nobody is locked out of their plan. |
| What does a day "only for Maria" do? | It replaces the shared parts of that day for her. The shared day stays as it was. Refused once she logged something in it. |
| Which planned weight is the line on the client page? | The weight the app asked for when the set was logged, kept with the set. A best lift that changes later doesn't rewrite it. |
| Where do Exercises go when clients get three tabs? | You, and each exercise in a workout still opens its video. |
| Who needs the coach? | New without a plan, pain this week, an unanswered message, a missed workout, or 5 kg or more off the plan. An answer after that clears it. |
| When do reminders come? | At 8 in the morning on the phone's own clock, on days with something planned that isn't done. |

## Requirements

- R1 Client: four questions after joining, then "is writing your first week" until something is planned.
- R2 Client and coach: messages, by day, with an unread mark. Sent later when there is no signal.
- R3 Coach: inbox and quick replies.
- R4 Group results per timed part, with levels, two orders and cheers.
- R5 You: kg or lb, best lifts, reminders, cheer notices, hiding results, leaving the group.
- R6 Coach: a day page with a live view of what each person sees, and a day for one person.
- R7 Coach: a client table with this week, done, felt, energy, who needs an answer first.
- R8 Coach: client page with planned against lifted, private notes, level, joining answers.
- R9 Client tab bar with three icons. Today header with messages and You.
- R10 New password link and changing your password.
- R11 Undo after saving a plan.
- R12 Motion as in `design/flows/motion.elyx`, a plain fade with reduced motion.

## Units

1. Database `social`: settings, messages, reads, intake, coach notes, levels, planned weight, day overrides, group results, cheers, leaving. Tests in `tests/social.test.ts` for each rule, including what a stranger and a teammate can't see.
2. Data layer: hooks, units, `needs()` as a pure function with tests.
3. Client screens: Today, questions, waiting, messages, group, progress, You.
4. Coach screens: clients, client page, inbox, day page, undo.
5. Notifications: service worker, subscriptions, edge function `notify`, morning job.
6. Browser tests on phone and laptop, privacy page and README.

## Risks

- Teammates now see times. `/privacy`, the join page and the README say so before anyone joins.
- A push message shows on a locked phone, so it never contains what someone wrote, only who wrote.
- Migrations go in before `main`, because every push to `main` is live.

## Done when

Database, unit and browser tests pass, a review found nothing serious open, and parkgym.fit serves it.
