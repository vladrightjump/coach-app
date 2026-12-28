---
title: Write a day as sections on one page
type: feat
date: 2026-12-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
---

# Write a day as sections on one page

## Goal

Vlad finds workouts hard to edit: every card looks like one exercise, and a card opens a form with ten controls. The approved drawing (https://claude.ai/artifact/DUXyQTez3iaKBLXQ5vvDAy) puts the day on one page. Each section holds many exercises, one line each, and one Done saves everything.

## Requirements

- R1 A section is called by its kind (Warm-up, Strength...) unless the coach names it. Parts saved earlier with the name of their first exercise show the kind too, without a migration. Timed parts keep their name, because results are compared by it.
- R2 An exercise is a card with sets, reps, rest and weight (% of best or kg) always visible, plus up and delete. Delete can be undone. (Changed after Vlad tried it: one line that opened on a tap hid too much.)
- R3 "Add an exercise" stays in every section and keeps the cursor, so several go in one after another.
- R4 Name, kind, minutes, time, day, copy, order and delete are behind the section's three dots.
- R5 One Done for the day. Nothing reaches clients before it. A section without content isn't saved, and a saved one that was emptied goes away.
- R6 One editor. A card in the week opens its day. The old form goes away, and everything it did stays possible: move or copy to another day, edit for one person or for everyone.
- R7 Clients see the section with the exercises in it, also while it is closed.

## Units

1. `lib/workout.ts`: `titleOf`, `finished`, `isEmpty`. Tests in `tests/training.test.ts`.
2. `pages/Section.tsx`: one section and its settings sheet. Replaces `PartFields.tsx`.
3. `pages/Day.tsx`: the page. `pages/Plan.tsx`: links to it. `PartForm.tsx` is deleted.
4. `Today`, `Session`, `Client`: titles and closed cards.
5. E2e on phone and laptop.

No database change: a part already holds up to 30 exercises, and `save_day` saves a day at once.
