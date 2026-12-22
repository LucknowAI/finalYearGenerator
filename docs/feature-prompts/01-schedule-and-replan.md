# Feature 01: Schedule tracking and "I'm behind" re-planning

Read `docs/feature-prompts/00-shared-rules.md` first.

## Goal

The tracker should know which week of the project the student is in, show whether they are on track, and re-plan when they fall behind. Re-planning means the AI re-scopes **only the unfinished work** into the weeks that are left, and the student previews the result before accepting it. A generic chatbot cannot do this because it does not know the student's progress. This app does.

## Part A: stable task ids (do this first)

`withTaskIds` assigns ids by position (`r-<phase>-<task>`), and `done`, `pushed` and `chats` are keyed by those ids. If the roadmap changes, the ids shift, and ticks and chats attach to the wrong tasks.

- Change `withTaskIds` so it **keeps an existing string `id`** and assigns a positional id only when a task has none. Existing saved projects already store their ids in `plan`, so nothing changes for them.
- Do the same for learning tasks.
- Add a helper `newTaskId(project)` that returns an id unique within the project (for example `r-x-<base36 time>-<n>`), for tasks created by a re-plan.
- Tests:
  - ids survive `withTaskIds` twice;
  - an import round trip keeps the ids;
  - a new plan without ids still gets `r-p-t`.

## Part B: completion dates

- Add `doneAt: { [taskId]: ISO string }`.
- `toggleTask` sets the date when a task is ticked and deletes it when the task is unticked.
- Keep `done` as a boolean map, so the rest of the app is unchanged.
- In `cleanProject`, keep only keys that are also in `done` and only values that parse as dates.
- Old projects have no dates; treat them as unknown.
- Add an optional `startedAt` (a date string, default `createdAt`). In the Build stage header, show a small "Project start date" editor, because many students create the project before the semester starts.

## Part C: schedule maths (pure functions in `src/services/schedule.js`, fully unit tested)

`phase.weeks` is free text from the LLM, such as `"1-2"`, `"Week 3 - 4"`, `"5"`, `"Weeks 9–10"` or `""`.

| Function | Returns |
|---|---|
| `phaseWeekRanges(project)` | `[{ from, to }]` for every phase. Parse numbers robustly; for missing or invalid values, spread the phases evenly over `durationWeeks`. Clamp to `1..durationWeeks` and keep them in order. |
| `currentWeek(project, now)` | `floor((now - start) / 7 days) + 1`, clamped to `1..durationWeeks`, plus `overdue: true` when `now` is past the last week |
| `scheduleStatus(project, now)` | See the fields and defaults below |

`scheduleStatus` returns `{ currentWeek, totalWeeks, weeksLeft, expectedDone, actualDone, behindBy, status }`:

- **`expectedDone`:** every roadmap task of finished phases, plus the current phase's tasks prorated by how far into that phase the student is.
- **`status`:** one of `ahead`, `on_track`, `behind`, `far_behind`. Defaults:
  - `behindBy <= 1` → `on_track`;
  - more done than expected → `ahead`;
  - `behindBy >= max(4, 20% of roadmap tasks)` → `far_behind`;
  - otherwise → `behind`.
- Count only roadmap tasks, not learning tasks.

Test these cases: week 1, the middle of the project, the last week, overdue, unparseable weeks, and a 2-week and a 52-week project.

## Part D: UI in the Build stage (`Roadmap` in `src/pages/ProjectPage.js`)

- In the header, show "Week X of N" and a status pill: On track / Ahead / Behind by N tasks / Project period over. Use the success colour for good states and the destructive colour sparingly.
- Highlight the current phase with a "This week" label. Give unfinished tasks of past phases a subtle "overdue" marker; announce it to screen readers as text, not colour only.
- When the status is `behind` or `far_behind`, show a card: "You're N tasks behind. Re-plan the remaining W weeks?"
- Always show a secondary "Re-plan remaining weeks" button. Before the request, show an optional textarea: "Anything the AI should know? (exams in week 9, no GPU, teammate left...)"

## Part E: backend `POST /project-replan`

### Request model

All fields are capped.

| Field | Type / limit |
|---|---|
| `api_key` | string |
| `language` | english / hindi / hinglish |
| `duration_weeks` | 2–52 |
| `current_week` | int |
| `project_title` | ≤ 200 |
| `project_summary` | ≤ 2000 |
| `tech_stack` | ≤ 1000 |
| `done_tasks` | list of ≤ 60 strings, each ≤ 240 |
| `remaining_phases` | list of ≤ 14 phases: `{ title, goal, weeks, tasks: [{ id, text, changes: [] }] }`, unfinished tasks only, ≤ 8 tasks each |
| `student_note` | ≤ 500 |

### Prompt

Template: `project/prompt/replan_prompt_v1.txt`. Builder: `project/replan_builder.py`. The prompt tells the AI to:

- re-scope only the remaining work into weeks `current_week..duration_weeks`;
- keep the core features that make the project work;
- simplify with each task's `changes`, and merge or drop optional tasks;
- keep testing, documentation and the final presentation in the last phase;
- respect the student's note;
- add nothing new unless it replaces dropped work more cheaply.

### Output

JSON only:

```json
{
  "summary": "2-3 sentences: what changed and why",
  "phases": [
    {
      "weeks": "8-9",
      "title": "...",
      "goal": "...",
      "tasks": [
        { "keep_id": "r-3-1 or null", "task": "...", "how": ["..."], "changes": ["..."], "done_when": "..." }
      ]
    }
  ],
  "dropped": [{ "id": "r-4-2", "reason": "..." }]
}
```

### Normalizer

Reuse `_roadmap_task` / `_phase` from `plan_builder.py`, and extend them for `keep_id`.

- A `keep_id` must be one of the remaining ids and may be used only once; otherwise set it to null.
- `dropped` ids must be remaining ids that are not kept.
- A remaining id that is neither kept nor dropped counts as dropped, with the reason "not included in the new plan".
- Clamp the week ranges to `current_week..duration_weeks`.
- Require at least one phase.
- Strip URLs.

Retry once on bad JSON. The response is `{ success, replan: { summary, phases, dropped }, model }`.

## Part F: preview, apply, undo

- **Preview** (a panel or modal; `Escape` closes it; focus moves into it and back): the summary, then the new phases with week ranges. Badge each task "Kept", "Changed" (kept, with different text) or "New". List the dropped tasks with their reasons. Buttons: "Apply new plan" and "Cancel".
- **Apply.** Build the new roadmap in a pure function `mergeReplan(project, replan)`:
  1. Keep every existing phase that has at least one done task, with **only its done tasks** (completed work stays visible).
  2. Append the new phases.
  3. Kept tasks reuse their old id, so their `pushed` marks and chats stay attached. New tasks get `newTaskId`.
  4. Before applying, push the old roadmap to `planHistory: [{ savedAt, roadmap }]`, keeping the last 3.
- **Undo.** Show "Undo re-plan" while `planHistory` is not empty. It restores the latest snapshot.
- Sanitize `planHistory` in `cleanProject`: cap it at 3 and check the roadmap shape. If the check is hard, it is acceptable to drop `planHistory` on import.

## Tests

- **Backend:**
  - normalizer: invalid or duplicate `keep_id`, implicit drops, week clamping, URL stripping, no phases → error then retry;
  - endpoint with `FakeModel`: 400 without a key; the prompt contains the current week and the remaining task ids; the prompt does **not** contain profile data.
- **Frontend:**
  - `schedule.js`;
  - `mergeReplan` (done tasks kept; `pushed` and chats still attached to kept ids);
  - `doneAt`, `startedAt` and `planHistory` through export → import;
  - ProjectPage: the status pill renders, the preview applies, undo works.

## Acceptance

A 14-week project started 7 weeks ago with 3 of 12 roadmap tasks done shows "Week 7 of 14 · Behind by N tasks". The student re-plans and sees the preview. After applying:

- done tasks keep their ticks, GitHub marks and chats;
- the progress bar recalculates;
- the new weeks start at week 7;
- "Undo re-plan" brings the old roadmap back.

## Out of scope

Notifications and reminders, server-side storage.
