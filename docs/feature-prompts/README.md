# Feature prompts

Ready-to-use prompts for an AI coding agent (Claude Code or similar) to build the next features of the Final Year Project Generator. Each prompt is written against the current code: real file names, function names, data shapes and test patterns.

## How to use

1. Commit your current work first, so each feature starts from a clean tree.
2. Start a fresh agent session at the repo root and paste:

   > Read `docs/feature-prompts/00-shared-rules.md`, then implement `docs/feature-prompts/01-schedule-and-replan.md`. Show me your plan before writing code.

3. Do **one feature per session or branch**. Review, run both test suites, try it in the browser, commit, then start the next.

## Features

| # | File | What it adds | AI call? | Size |
|---|---|---|---|---|
| 00 | [00-shared-rules.md](00-shared-rules.md) | Rules every feature must follow (architecture, privacy, security, tests) | — | — |
| 01 | [01-schedule-and-replan.md](01-schedule-and-replan.md) | "Am I behind?" schedule tracking, plus AI re-plan of the remaining roadmap | Yes (re-plan only) | M |
| 02 | [02-viva-simulator.md](02-viva-simulator.md) | Mock viva / review examiner on the student's own project, with scoring | Yes | M–L |
| 03 | [03-architecture-diagrams.md](03-architecture-diagrams.md) | Architecture diagram, DFD and Gantt from plan data, plus a use-case diagram, exportable for the report | Use-case diagram only | M |
| 04 | [04-github-verification.md](04-github-verification.md) | Commit heatmap and commit-to-task linking from a public repo | No | M |
| 05 | [05-guide-weekly-report.md](05-guide-weekly-report.md) | Weekly progress report for the guide: PDF, WhatsApp text, read-only share link, printable logbook | Optional polish | M |
| 06 | [06-novelty-check.md](06-novelty-check.md) | Novelty score and literature survey from real papers and repos | Yes | L |
| 07 | [07-quick-wins.md](07-quick-wins.md) | Calendar `.ics` export, resume and LinkedIn bullets, team mode | 7B only | S each |

## Suggested order

**01 → 03 → 02 → 05 → 04 → 07 → 06**

- **01** first: it adds `startedAt`, `doneAt` and `src/services/schedule.js`, which 03, 05 and 07A reuse.
- **03** next: no AI and no backend, so it is quick and impressive in reviews.
- **02** is the strongest differentiator for students.
- **05** gets better once 01, 02 and 04 exist, but works without them.
- **06** is the largest and depends on outside APIs, so it comes last.

Every prompt says how to behave when an earlier feature is missing, so the order is a recommendation, not a requirement.
