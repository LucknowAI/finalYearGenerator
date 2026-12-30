# Feature 07: Quick wins: calendar export, resume bullets, team mode

Read `docs/feature-prompts/00-shared-rules.md` first. These are three small, independent features. Build and verify them **one at a time, in this order**, with a separate commit for each.

---

## 7A. Export the roadmap to Google Calendar / Outlook (`.ics`), no AI

### Pure logic: `src/services/calendar.js`

`buildIcs(project, { now })` returns an iCalendar string (RFC 5545):

- `BEGIN:VCALENDAR`, `VERSION:2.0`, `PRODID:-//FYP Generator//Roadmap//EN`, `CALSCALE:GREGORIAN`.
- **One all-day `VEVENT` per phase:**
  - `DTSTART;VALUE=DATE` is the phase's first week start; `DTEND;VALUE=DATE` is the **exclusive** end date (the day after the last day);
  - `SUMMARY:Phase 2 — <title>`;
  - `DESCRIPTION` lists the tasks as `- task` lines.
- **One all-day `VEVENT` per phase deadline** (the phase's last day): `SUMMARY:Deadline: <phase title>`, plus a `VALARM` (`TRIGGER:-P1D`, `ACTION:DISPLAY`).
- **Dates:**
  - start from `project.startedAt || project.createdAt`;
  - week ranges come from `phaseWeekRanges` in `src/services/schedule.js` if feature 01 exists; otherwise use a local parser of `phase.weeks` with an even-spread fallback.
- **Format details:**
  - escape text per RFC 5545 (`\\`, `;`, `,` and newlines as `\n`);
  - **fold lines longer than 75 octets** (UTF-8 bytes, not characters) with CRLF plus a space;
  - use CRLF line endings throughout;
  - `UID` is `<project.id>-<phase-index>-<kind>@fyp-generator`, stable, so re-importing updates instead of duplicating in some clients;
  - `DTSTAMP` comes from `now`, in UTC.
- Skip phases that have no tasks.

### UI

A "Add to calendar (.ics)" button on `ProjectPage` (roadmap header) that downloads `<title-slug>-roadmap.ics`, with a short help line: "Google Calendar → Settings → Import".

### Tests

- Exact output for a small fixed project and `now`: CRLF endings, folding of a long line containing multibyte Hindi text, escaping, exclusive `DTEND`, `VALARM` present, stable UIDs.
- Unparseable `weeks` handled.

---

## 7B. Resume and LinkedIn bullets (AI, unlocked by progress)

### Backend: `POST /resume-bullets`

- **Request:** `api_key`, `language` (bullets are always in English, since resumes are English; `language` only affects the short tips), `project_title`, `overview` (≤ 1000), `tech_stack` (≤ 30 × 60), `components` (≤ 12 × 160), `completed_tasks` (≤ 40 × 240), `github_url` (optional, validated `https://github.com/owner/repo`), `metrics` (optional, student-written, ≤ 500).
- **Prompt** (`project/prompt/resume_prompt_v1.txt`). Return JSON:

  ```json
  { "resume_bullets": ["4-5 bullets"], "linkedin_post": "...", "skills": ["..."], "tips": ["..."] }
  ```

  - **Resume bullets:** action verb + what was built + tech used + impact, at most 25 words each.
  - **LinkedIn post:** first person, 80–150 words, 3–5 hashtags, **no emojis spam** (at most 2).
  - **Skills:** at most 12.
  - **Tips:** 2–3, in the chosen language.
- **Honesty rule:** use only the completed tasks and metrics given. **Never invent numbers, users, accuracy or results.** When there are no metrics, write impact without numbers, and add a tip telling the student to add real metrics.
- **Normalizer:** caps; strip URLs from everything except the `github_url` the student gave (which the frontend appends).

### Frontend

- A "Resume & LinkedIn" card on `ProjectPage`, enabled once build progress is at least 50%, with a tooltip explaining the lock.
- An optional "Real results (accuracy, users, speed…)" textarea, passed as `metrics`.
- The output has copy buttons per bullet and for the whole block, and for the LinkedIn post (with a character count).
- Save the last result in `project.resume = { createdAt, ...result }`, sanitized in `cleanProject`.

### Tests

- Backend: the prompt includes the completed tasks and metrics; the normalizer caps; URLs stripped; a bad `github_url` rejected with 400 (or ignored, but tested); 400 without a key; `FakeModel` JSON path.
- Frontend: locked under 50%, enabled at 50%, copy works, storage sanitizing.

---

## 7C. Team mode: assign tasks to members, no AI

> Replaced by team projects, which are shared online. See "Team projects (optional)" in the main `README.md`. Do not build the local version below.

Many final year projects are done by teams of 2–4. The form already asks team vs individual (check `src/data/formOptions.js` and `FormData` in `project/main.py` for the exact field), but the tracker ignores it.

### Data, in `projects.js` and sanitized in `cleanProject`

- `project.team = [{ id, name, color }]`, 1–5 members.
  - `name` is at most 40 characters;
  - `color` comes from a fixed palette, chosen by index; never store raw CSS from input;
  - the default is one member, "Me".
- `project.assignees = { [taskId]: memberId }`, for learning and roadmap tasks.
  - Sanitize: drop entries whose member or task no longer exists.
  - Removing a member unassigns their tasks.
- **Member names never go to the AI.** Check that no request body includes them.

### UI

- A "Team" settings popover on `ProjectPage`: add, rename and remove members (removing asks for confirmation inline, not with `window.confirm`).
- **Task assignment:** each task gets a small assignee chip. Clicking it opens a menu of members plus "Unassigned". The menu is keyboard accessible and announces "Assigned to Riya".
- **Filter:** "Everyone / per member / Unassigned" chips above the roadmap.
- **Per-member progress:** a bar per member showing done / assigned.
- If feature 05 exists, the weekly report gains an optional "By member" section in the printed report only, since names stay local.
- Hide the team UI for a single member who is "Me", apart from a small "Working in a team? Add members" link.

### Tests

- Storage: add, rename and remove a member (removal unassigns tasks); stale assignments dropped on import; the member cap; colors only from the palette.
- UI: assign via keyboard, the filter shows the right tasks, per-member progress numbers.
- No request payload contains member names. Spy on `fetch` in an existing chat or plan test.

---

## Acceptance (all three)

- The `.ics` file imports into Google Calendar with one bar per phase and deadline reminders.
- Resume bullets show only after 50% progress, contain no invented numbers, and copy cleanly.
- A 3-person team can split tasks, filter to "my tasks", and see per-member progress.
- Everything survives export, import and reload.
