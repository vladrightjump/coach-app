---
title: For time, AMRAP, EMOM and Tabata on every section
type: feat
date: 2026-12-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
---

# For time, AMRAP, EMOM and Tabata on every section

## Goal

Vlad writes CrossFit and HYROX workouts and can only write sets today. A coach picks how a section runs, and clients log what fits it.

## Decision

Vlad picked one choice at the top of the section (2026-12-28). Not picked: blocks inside a section (one more level to edit), and a choice on each exercise (several exercises can't share one AMRAP). Everfit and Strivee also set it on the whole block.

## Requirements

- R1 Every section has "How it runs": Sets, For time, AMRAP, EMOM, Tabata, each explained in a few words.
- R2 Each has only its own numbers. For time: rounds, time cap. AMRAP: minutes. EMOM: every, minutes, and with several exercises whether they take turns. Tabata: rounds, work, rest.
- R3 Outside Sets, exercises have no sets or rest. Going back to Sets brings them back while the page is open.
- R4 The week, the preview and the client's day say it in one line, such as "AMRAP 12 min".
- R5 Clients log their time for a For time, and rounds and extra reps for an AMRAP. The rest is marked as done.
- R6 Parts saved earlier with "They log their time" show as For time, without a migration.
- R7 Ready-made HYROX and CrossFit workouts are added in one tap, matched to the coach's library, and can be changed like any section.
- R8 A Tabata asks nothing of an exercise but its weight, because the clock says how much. (Added after Vlad tried it.)
- R9 Sections are lettered in the order of the day, and their exercises numbered: B, B1, B2. The coach and the clients see the same marks. They follow the order, so nothing is stored. (Added after Vlad tried it.)
- R10 Where exercises take turns, each says when it comes: Minute 1, 2 in an EMOM and Round 1, 2 in a Tabata, instead of B1, B2. After the last one it starts from the top, so 8 rounds of 4 exercises are 2 times through. (Added after Vlad tried it.)

## Not now

A running clock, results other than time in the group ranking, and a coach's own saved workouts.

## Units

1. Migration `20261228140000_formats.sql`: `workout_parts.format`, score `rounds`, `part_logs.rounds` and `reps`, `save_day`. Tests in `tests/workouts.test.ts` and `tests/social.test.ts`.
2. `lib/format.ts` and `lib/ready.ts`, with tests.
3. `Section.tsx`, `Pick.tsx`, `Day.tsx`: writing.
4. `Plan`, `Today`, `Session`, `Client`: reading and logging.
5. E2e on phone and laptop.
