---
title: Drag sections up and down, and a Test section
type: feat
date: 2026-12-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
---

# Drag sections up and down, and a Test section

## Goal

Vlad wants to reorder the sections of a day by dragging them, and to give clients a test of one movement or a known fitness test, so progress can be seen.

## Decision

- Dragging uses a handle, not the whole card or a long press: a section is full of fields, and a finger on it usually wants to scroll.
- The sections fold to one line while one is dragged. Without that a section can be taller than a phone.
- A test is a kind of section, not a way to run any section. It has its own color, so a test day stands out in the week.
- Vlad picked that a higher 1 rep max becomes the client's best by itself (2026-12-28), so the percentages in the plan follow it.

## Requirements

- R1 Every section the coach may change has a handle. It works with a finger, a mouse and the arrow keys, and Escape cancels. Move up and Move down stay in the menu.
- R2 The letters follow the new order. Nothing is saved before Done.
- R3 A Test section takes any exercise. The coach picks what counts: heaviest weight, most reps, fastest time, longest distance, most calories or longest hold, and how much is asked.
- R4 A test can also be one workout for time or an AMRAP, with one result.
- R5 Ready-made fitness tests, HYROX included, are added in one tap.
- R6 Clients save one result for each test and see the last one. Only the same test is compared: a 2000 m row with a 2000 m row.
- R7 Progress and the coach's page of a client list each test with its latest result and the change.
- R8 A 1 rep max above the client's best becomes it, and they are told. Correcting or removing that result takes it back.

## Not now

Dragging exercises inside a section, charts for tests, and a group ranking of tests.

## Units

1. Migration `20261228150000_tests.sql`: kind `test`, `set_logs.test` and `value`, two exercises of the HYROX test.
2. `lib/sort.ts`, used by `Day.tsx`.
3. `lib/test.ts`, `Section.tsx`, `ReadySheet.tsx`: writing.
4. `TestResult.tsx`, `Today.tsx`, `Results.tsx`, `Client.tsx`: logging and reading.
5. Tests: `tests/tests.test.ts`, `tests/workouts.test.ts`, e2e on phone and laptop.
